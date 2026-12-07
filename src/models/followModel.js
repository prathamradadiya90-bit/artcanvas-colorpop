const db = require('../config/db');
const { parsePositiveInt, parsePagination } = require('../utils/params');
const notificationModel = require('./notificationModel');

function ensureJsonCollections(store) {
  store.user_follows = store.user_follows || [];
  store.counters = store.counters || {};
  store.counters.user_follows = store.counters.user_follows || 0;
}

function validateFollowPair(followerId, targetUserId, selfMessage = 'You cannot follow yourself') {
  const numFollowerId = Number(followerId);
  const numTargetId = parsePositiveInt(targetUserId, 'user_id');
  if (numFollowerId === numTargetId) {
    const err = new Error(selfMessage);
    err.statusCode = 400;
    throw err;
  }
  return { numFollowerId, numTargetId };
}

async function getFollowStats(targetUserId, currentUserId = null) {
  const numTargetId = parsePositiveInt(targetUserId, 'user_id');
  const uid = currentUserId ? Number(currentUserId) : null;

  if (db.getMode() === 'postgres') {
    const { rows } = await db.getPool().query(
      `SELECT
         (SELECT COUNT(*)::int FROM user_follows WHERE following_id = $1 AND status = 'accepted') AS followers_count,
         (SELECT COUNT(*)::int FROM user_follows WHERE follower_id = $1 AND status = 'accepted') AS following_count,
         COALESCE(
           (SELECT status FROM user_follows WHERE follower_id = $2 AND following_id = $1 LIMIT 1),
           'none'
         ) AS follow_status,
         EXISTS (
           SELECT 1 FROM user_follows WHERE follower_id = $1 AND following_id = $2 AND status = 'accepted'
         ) AS is_followed_by,
         EXISTS (
           SELECT 1 FROM user_follows WHERE follower_id = $1 AND following_id = $2 AND status = 'pending'
         ) AS has_pending_request_from`,
      [numTargetId, uid]
    );
    const r = rows[0];
    return {
      followers_count: r.followers_count,
      following_count: r.following_count,
      follow_status: r.follow_status,
      is_following: r.follow_status === 'accepted',
      is_requested: r.follow_status === 'pending',
      is_followed_by: Boolean(r.is_followed_by),
      has_pending_request_from: Boolean(r.has_pending_request_from),
    };
  }

  const store = db.getJsonStore();
  ensureJsonCollections(store);
  const follows = store.user_follows;
  const outgoing = uid
    ? follows.find((f) => f.follower_id === uid && f.following_id === numTargetId)
    : null;
  const followStatus = outgoing ? outgoing.status || 'accepted' : 'none';
  const incoming = uid
    ? follows.find((f) => f.follower_id === numTargetId && f.following_id === uid)
    : null;

  return {
    followers_count: follows.filter(
      (f) => f.following_id === numTargetId && (f.status || 'accepted') === 'accepted'
    ).length,
    following_count: follows.filter(
      (f) => f.follower_id === numTargetId && (f.status || 'accepted') === 'accepted'
    ).length,
    follow_status: followStatus,
    is_following: followStatus === 'accepted',
    is_requested: followStatus === 'pending',
    is_followed_by: Boolean(incoming && (incoming.status || 'accepted') === 'accepted'),
    has_pending_request_from: Boolean(incoming && incoming.status === 'pending'),
  };
}

async function follow(followerId, targetUserId) {
  const { numFollowerId, numTargetId } = validateFollowPair(followerId, targetUserId);

  if (db.getMode() === 'postgres') {
    const userRes = await db.getPool().query(
      'SELECT id, is_private FROM users WHERE id = $1',
      [numTargetId]
    );
    if (userRes.rowCount === 0) return null;

    const targetIsPrivate = Boolean(userRes.rows[0].is_private);
    const desiredStatus = targetIsPrivate ? 'pending' : 'accepted';

    const existing = await db.getPool().query(
      'SELECT id, status FROM user_follows WHERE follower_id = $1 AND following_id = $2',
      [numFollowerId, numTargetId]
    );

    if (existing.rowCount === 0) {
      await db.getPool().query(
        `INSERT INTO user_follows (follower_id, following_id, status)
         VALUES ($1, $2, $3)`,
        [numFollowerId, numTargetId, desiredStatus]
      );
      await notificationModel.createNotification({
        recipientId: numTargetId,
        actorId: numFollowerId,
        type: desiredStatus === 'pending' ? 'follow_request' : 'follow',
      });
    }

    const stats = await getFollowStats(numTargetId, numFollowerId);
    return {
      user_id: numTargetId,
      following: stats.is_following,
      requested: stats.is_requested,
      ...stats,
    };
  }

  const store = db.getJsonStore();
  ensureJsonCollections(store);
  const targetUser = (store.users || []).find((u) => u.id === numTargetId);
  if (!targetUser) return null;

  const desiredStatus = targetUser.is_private ? 'pending' : 'accepted';
  const existing = store.user_follows.find(
    (f) => f.follower_id === numFollowerId && f.following_id === numTargetId
  );

  if (!existing) {
    store.counters.user_follows += 1;
    store.user_follows.push({
      id: store.counters.user_follows,
      follower_id: numFollowerId,
      following_id: numTargetId,
      status: desiredStatus,
      created_at: new Date().toISOString(),
    });
    db.saveJsonStore();
    await notificationModel.createNotification({
      recipientId: numTargetId,
      actorId: numFollowerId,
      type: desiredStatus === 'pending' ? 'follow_request' : 'follow',
    });
  }

  const stats = await getFollowStats(numTargetId, numFollowerId);
  return {
    user_id: numTargetId,
    following: stats.is_following,
    requested: stats.is_requested,
    ...stats,
  };
}

async function unfollow(followerId, targetUserId) {
  const { numFollowerId, numTargetId } = validateFollowPair(followerId, targetUserId);

  if (db.getMode() === 'postgres') {
    const userRes = await db.getPool().query('SELECT id FROM users WHERE id = $1', [numTargetId]);
    if (userRes.rowCount === 0) return null;

    const deleted = await db.getPool().query(
      'DELETE FROM user_follows WHERE follower_id = $1 AND following_id = $2',
      [numFollowerId, numTargetId]
    );
    if (deleted.rowCount > 0) {
      await Promise.all([
        notificationModel.removeLikeNotification({
          recipientId: numTargetId,
          actorId: numFollowerId,
          type: 'follow',
        }),
        notificationModel.removeLikeNotification({
          recipientId: numTargetId,
          actorId: numFollowerId,
          type: 'follow_request',
        }),
      ]);
    }
    const stats = await getFollowStats(numTargetId, numFollowerId);
    return { user_id: numTargetId, following: false, requested: false, ...stats };
  }

  const store = db.getJsonStore();
  ensureJsonCollections(store);
  const targetUser = (store.users || []).find((u) => u.id === numTargetId);
  if (!targetUser) return null;

  const idx = store.user_follows.findIndex(
    (f) => f.follower_id === numFollowerId && f.following_id === numTargetId
  );
  if (idx !== -1) {
    store.user_follows.splice(idx, 1);
    db.saveJsonStore();
    await Promise.all([
      notificationModel.removeLikeNotification({
        recipientId: numTargetId,
        actorId: numFollowerId,
        type: 'follow',
      }),
      notificationModel.removeLikeNotification({
        recipientId: numTargetId,
        actorId: numFollowerId,
        type: 'follow_request',
      }),
    ]);
  }

  const stats = await getFollowStats(numTargetId, numFollowerId);
  return { user_id: numTargetId, following: false, requested: false, ...stats };
}

async function toggleFollow(followerId, targetUserId) {
  const { numFollowerId, numTargetId } = validateFollowPair(followerId, targetUserId);
  const stats = await getFollowStats(numTargetId, numFollowerId);
  if (stats.is_following || stats.is_requested) {
    return unfollow(numFollowerId, numTargetId);
  }
  return follow(numFollowerId, numTargetId);
}

async function acceptFollowRequest(recipientId, requesterId) {
  const { numFollowerId: numRecipientId, numTargetId: numRequesterId } = validateFollowPair(
    recipientId,
    requesterId,
    'Invalid follow request'
  );

  if (db.getMode() === 'postgres') {
    const updated = await db.getPool().query(
      `UPDATE user_follows
       SET status = 'accepted'
       WHERE follower_id = $1 AND following_id = $2 AND status = 'pending'
       RETURNING id`,
      [numRequesterId, numRecipientId]
    );
    if (updated.rowCount === 0) return null;

    await Promise.all([
      notificationModel.removeLikeNotification({
        recipientId: numRecipientId,
        actorId: numRequesterId,
        type: 'follow_request',
      }),
      notificationModel.createNotification({
        recipientId: numRecipientId,
        actorId: numRequesterId,
        type: 'follow',
      }),
      notificationModel.createNotification({
        recipientId: numRequesterId,
        actorId: numRecipientId,
        type: 'follow_accepted',
      }),
    ]);

    const stats = await getFollowStats(numRequesterId, numRecipientId);
    return { accepted: true, requester_id: numRequesterId, ...stats };
  }

  const store = db.getJsonStore();
  ensureJsonCollections(store);
  const reqRow = store.user_follows.find(
    (f) => f.follower_id === numRequesterId && f.following_id === numRecipientId && f.status === 'pending'
  );
  if (!reqRow) return null;

  reqRow.status = 'accepted';
  db.saveJsonStore();

  await Promise.all([
    notificationModel.removeLikeNotification({
      recipientId: numRecipientId,
      actorId: numRequesterId,
      type: 'follow_request',
    }),
    notificationModel.createNotification({
      recipientId: numRecipientId,
      actorId: numRequesterId,
      type: 'follow',
    }),
    notificationModel.createNotification({
      recipientId: numRequesterId,
      actorId: numRecipientId,
      type: 'follow_accepted',
    }),
  ]);

  const stats = await getFollowStats(numRequesterId, numRecipientId);
  return { accepted: true, requester_id: numRequesterId, ...stats };
}

async function declineFollowRequest(recipientId, requesterId) {
  const { numFollowerId: numRecipientId, numTargetId: numRequesterId } = validateFollowPair(
    recipientId,
    requesterId,
    'Invalid follow request'
  );

  if (db.getMode() === 'postgres') {
    const deleted = await db.getPool().query(
      `DELETE FROM user_follows
       WHERE follower_id = $1 AND following_id = $2 AND status = 'pending'`,
      [numRequesterId, numRecipientId]
    );
    if (deleted.rowCount === 0) return null;

    await notificationModel.removeLikeNotification({
      recipientId: numRecipientId,
      actorId: numRequesterId,
      type: 'follow_request',
    });
    return { declined: true, requester_id: numRequesterId };
  }

  const store = db.getJsonStore();
  ensureJsonCollections(store);
  const idx = store.user_follows.findIndex(
    (f) => f.follower_id === numRequesterId && f.following_id === numRecipientId && f.status === 'pending'
  );
  if (idx === -1) return null;

  store.user_follows.splice(idx, 1);
  db.saveJsonStore();

  await notificationModel.removeLikeNotification({
    recipientId: numRecipientId,
    actorId: numRequesterId,
    type: 'follow_request',
  });
  return { declined: true, requester_id: numRequesterId };
}

async function listFollowList({ mode, targetUserId, currentUserId = null, limit = 30, offset = 0 }) {
  const numTargetId = parsePositiveInt(targetUserId, 'user_id');
  const safePagination = parsePagination({ limit, offset }, { defaultLimit: 30, maxLimit: 100 });
  const uid = currentUserId ? Number(currentUserId) : null;
  const isFollowersOrRequests = mode === 'followers' || mode === 'requests';
  const statusFilter = mode === 'requests' ? 'pending' : 'accepted';

  if (db.getMode() === 'postgres') {
    const userRes = await db.getPool().query('SELECT id FROM users WHERE id = $1', [numTargetId]);
    if (userRes.rowCount === 0) return null;

    const joinCol = isFollowersOrRequests ? 'uf.follower_id' : 'uf.following_id';
    const whereCol = isFollowersOrRequests ? 'uf.following_id' : 'uf.follower_id';

    const [rowsRes, countRes] = await Promise.all([
      db.getPool().query(
        `SELECT u.id, u.name, u.username, u.avatar_url, u.bio, u.is_pro, u.is_private,
                uf.created_at AS followed_at,
                EXISTS (
                  SELECT 1 FROM user_follows f1
                  WHERE f1.follower_id = $2 AND f1.following_id = u.id AND f1.status = 'accepted'
                ) AS is_following,
                EXISTS (
                  SELECT 1 FROM user_follows f_req
                  WHERE f_req.follower_id = $2 AND f_req.following_id = u.id AND f_req.status = 'pending'
                ) AS is_requested,
                EXISTS (
                  SELECT 1 FROM user_follows f2
                  WHERE f2.follower_id = u.id AND f2.following_id = $2 AND f2.status = 'accepted'
                ) AS is_followed_by
         FROM user_follows uf
         JOIN users u ON u.id = ${joinCol}
         WHERE ${whereCol} = $1 AND uf.status = $5
         ORDER BY uf.created_at DESC, uf.id DESC
         LIMIT $3 OFFSET $4`,
        [numTargetId, uid, safePagination.limit, safePagination.offset, statusFilter]
      ),
      db.getPool().query(
        `SELECT COUNT(*)::int AS total FROM user_follows uf WHERE ${whereCol} = $1 AND uf.status = $2`,
        [numTargetId, statusFilter]
      ),
    ]);

    return {
      users: rowsRes.rows.map((r) => ({
        ...r,
        is_private: Boolean(r.is_private),
        is_following: Boolean(r.is_following),
        is_requested: Boolean(r.is_requested),
        is_followed_by: Boolean(r.is_followed_by),
      })),
      total: countRes.rows[0].total,
      limit: safePagination.limit,
      offset: safePagination.offset,
    };
  }

  const store = db.getJsonStore();
  ensureJsonCollections(store);
  const targetUser = (store.users || []).find((u) => u.id === numTargetId);
  if (!targetUser) return null;

  const follows = store.user_follows;
  const matching = follows
    .filter(
      (f) =>
        (f.status || 'accepted') === statusFilter &&
        (isFollowersOrRequests ? f.following_id === numTargetId : f.follower_id === numTargetId)
    )
    .sort((a, b) => b.id - a.id);

  const paged = matching
    .slice(safePagination.offset, safePagination.offset + safePagination.limit)
    .map((f) => {
      const otherId = isFollowersOrRequests ? f.follower_id : f.following_id;
      const u = (store.users || []).find((entry) => entry.id === otherId);
      if (!u) return null;
      return {
        id: u.id,
        name: u.name,
        username: u.username || null,
        avatar_url: u.avatar_url || null,
        bio: u.bio || null,
        is_pro: Boolean(u.is_pro),
        is_private: Boolean(u.is_private),
        followed_at: f.created_at,
        is_following: uid
          ? follows.some(
              (x) => x.follower_id === uid && x.following_id === u.id && (x.status || 'accepted') === 'accepted'
            )
          : false,
        is_requested: uid
          ? follows.some((x) => x.follower_id === uid && x.following_id === u.id && x.status === 'pending')
          : false,
        is_followed_by: uid
          ? follows.some(
              (x) => x.follower_id === u.id && x.following_id === uid && (x.status || 'accepted') === 'accepted'
            )
          : false,
      };
    })
    .filter(Boolean);

  return {
    users: paged,
    total: matching.length,
    limit: safePagination.limit,
    offset: safePagination.offset,
  };
}

module.exports = {
  getFollowStats,
  follow,
  unfollow,
  toggleFollow,
  acceptFollowRequest,
  declineFollowRequest,
  listFollowList,
  ensureJsonCollections,
};
