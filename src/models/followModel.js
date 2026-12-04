const db = require('../config/db');
const { parsePositiveInt, parsePagination } = require('../utils/params');
const notificationModel = require('./notificationModel');

function ensureJsonCollections(store) {
  store.user_follows = store.user_follows || [];
  store.counters = store.counters || {};
  store.counters.user_follows = store.counters.user_follows || 0;
}

function validateFollowPair(followerId, targetUserId) {
  const numFollowerId = Number(followerId);
  const numTargetId = parsePositiveInt(targetUserId, 'user_id');
  if (numFollowerId === numTargetId) {
    const err = new Error('You cannot follow yourself');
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
         (SELECT COUNT(*)::int FROM user_follows WHERE following_id = $1) AS followers_count,
         (SELECT COUNT(*)::int FROM user_follows WHERE follower_id = $1) AS following_count,
         EXISTS (
           SELECT 1 FROM user_follows WHERE follower_id = $2 AND following_id = $1
         ) AS is_following,
         EXISTS (
           SELECT 1 FROM user_follows WHERE follower_id = $1 AND following_id = $2
         ) AS is_followed_by`,
      [numTargetId, uid]
    );
    const r = rows[0];
    return {
      followers_count: r.followers_count,
      following_count: r.following_count,
      is_following: Boolean(r.is_following),
      is_followed_by: Boolean(r.is_followed_by),
    };
  }

  const store = db.getJsonStore();
  ensureJsonCollections(store);
  const follows = store.user_follows;
  return {
    followers_count: follows.filter((f) => f.following_id === numTargetId).length,
    following_count: follows.filter((f) => f.follower_id === numTargetId).length,
    is_following: uid ? follows.some((f) => f.follower_id === uid && f.following_id === numTargetId) : false,
    is_followed_by: uid ? follows.some((f) => f.follower_id === numTargetId && f.following_id === uid) : false,
  };
}

async function follow(followerId, targetUserId) {
  const { numFollowerId, numTargetId } = validateFollowPair(followerId, targetUserId);

  if (db.getMode() === 'postgres') {
    const userRes = await db.getPool().query('SELECT id FROM users WHERE id = $1', [numTargetId]);
    if (userRes.rowCount === 0) return null;

    const inserted = await db.getPool().query(
      `INSERT INTO user_follows (follower_id, following_id)
       VALUES ($1, $2)
       ON CONFLICT (follower_id, following_id) DO NOTHING
       RETURNING id`,
      [numFollowerId, numTargetId]
    );

    if (inserted.rowCount > 0) {
      await notificationModel.createNotification({
        recipientId: numTargetId,
        actorId: numFollowerId,
        type: 'follow',
      });
    }

    const stats = await getFollowStats(numTargetId, numFollowerId);
    return { user_id: numTargetId, following: true, ...stats };
  }

  const store = db.getJsonStore();
  ensureJsonCollections(store);
  const targetUser = (store.users || []).find((u) => u.id === numTargetId);
  if (!targetUser) return null;

  const exists = store.user_follows.some(
    (f) => f.follower_id === numFollowerId && f.following_id === numTargetId
  );
  if (!exists) {
    store.counters.user_follows += 1;
    store.user_follows.push({
      id: store.counters.user_follows,
      follower_id: numFollowerId,
      following_id: numTargetId,
      created_at: new Date().toISOString(),
    });
    db.saveJsonStore();
    await notificationModel.createNotification({
      recipientId: numTargetId,
      actorId: numFollowerId,
      type: 'follow',
    });
  }

  const stats = await getFollowStats(numTargetId, numFollowerId);
  return { user_id: numTargetId, following: true, ...stats };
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
      await notificationModel.removeLikeNotification({
        recipientId: numTargetId,
        actorId: numFollowerId,
        type: 'follow',
      });
    }
    const stats = await getFollowStats(numTargetId, numFollowerId);
    return { user_id: numTargetId, following: false, ...stats };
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
    await notificationModel.removeLikeNotification({
      recipientId: numTargetId,
      actorId: numFollowerId,
      type: 'follow',
    });
  }

  const stats = await getFollowStats(numTargetId, numFollowerId);
  return { user_id: numTargetId, following: false, ...stats };
}

async function toggleFollow(followerId, targetUserId) {
  const { numFollowerId, numTargetId } = validateFollowPair(followerId, targetUserId);
  const stats = await getFollowStats(numTargetId, numFollowerId);
  if (stats.is_following) {
    return unfollow(numFollowerId, numTargetId);
  }
  return follow(numFollowerId, numTargetId);
}

async function listFollowList({ mode, targetUserId, currentUserId = null, limit = 30, offset = 0 }) {
  const numTargetId = parsePositiveInt(targetUserId, 'user_id');
  const safePagination = parsePagination({ limit, offset }, { defaultLimit: 30, maxLimit: 100 });
  const uid = currentUserId ? Number(currentUserId) : null;
  const isFollowers = mode === 'followers';

  if (db.getMode() === 'postgres') {
    const userRes = await db.getPool().query('SELECT id FROM users WHERE id = $1', [numTargetId]);
    if (userRes.rowCount === 0) return null;

    const joinCol = isFollowers ? 'uf.follower_id' : 'uf.following_id';
    const whereCol = isFollowers ? 'uf.following_id' : 'uf.follower_id';

    const [rowsRes, countRes] = await Promise.all([
      db.getPool().query(
        `SELECT u.id, u.name, u.username, u.avatar_url, u.bio, u.is_pro,
                uf.created_at AS followed_at,
                EXISTS (
                  SELECT 1 FROM user_follows f1
                  WHERE f1.follower_id = $2 AND f1.following_id = u.id
                ) AS is_following,
                EXISTS (
                  SELECT 1 FROM user_follows f2
                  WHERE f2.follower_id = u.id AND f2.following_id = $2
                ) AS is_followed_by
         FROM user_follows uf
         JOIN users u ON u.id = ${joinCol}
         WHERE ${whereCol} = $1
         ORDER BY uf.created_at DESC, uf.id DESC
         LIMIT $3 OFFSET $4`,
        [numTargetId, uid, safePagination.limit, safePagination.offset]
      ),
      db.getPool().query(
        `SELECT COUNT(*)::int AS total FROM user_follows uf WHERE ${whereCol} = $1`,
        [numTargetId]
      ),
    ]);

    return {
      users: rowsRes.rows.map((r) => ({
        ...r,
        is_following: Boolean(r.is_following),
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
    .filter((f) => (isFollowers ? f.following_id === numTargetId : f.follower_id === numTargetId))
    .sort((a, b) => b.id - a.id);

  const paged = matching
    .slice(safePagination.offset, safePagination.offset + safePagination.limit)
    .map((f) => {
      const otherId = isFollowers ? f.follower_id : f.following_id;
      const u = (store.users || []).find((entry) => entry.id === otherId);
      if (!u) return null;
      return {
        id: u.id,
        name: u.name,
        username: u.username || null,
        avatar_url: u.avatar_url || null,
        bio: u.bio || null,
        is_pro: Boolean(u.is_pro),
        followed_at: f.created_at,
        is_following: uid
          ? follows.some((x) => x.follower_id === uid && x.following_id === u.id)
          : false,
        is_followed_by: uid
          ? follows.some((x) => x.follower_id === u.id && x.following_id === uid)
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
  listFollowList,
  ensureJsonCollections,
};
