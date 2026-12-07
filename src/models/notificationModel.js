const db = require('../config/db');
const { parsePositiveInt, parsePagination } = require('../utils/params');
const { sendNotificationPush } = require('../utils/pushNotifications');

const MESSAGE_BY_TYPE = {
  post_like: 'liked your post',
  post_comment: 'commented on your post',
  comment_reply: 'replied to your comment',
  comment_like: 'liked your comment',
  follow: 'started following you',
  follow_request: 'requested to follow you',
  follow_accepted: 'accepted your follow request',
};

const LIKE_TYPES = new Set(['post_like', 'comment_like', 'follow', 'follow_request', 'follow_accepted']);

function ensureJsonCollections(store) {
  store.notifications = store.notifications || [];
  store.counters = store.counters || {};
  store.counters.notifications = store.counters.notifications || 0;
}

function formatJsonNotification(notif, store) {
  const actor = (store.users || []).find((u) => u.id === notif.actor_id);
  const post = notif.post_id ? (store.posts || []).find((p) => p.id === notif.post_id) : null;
  const drawing = notif.drawing_id
    ? (store.drawings || []).find((d) => d.id === notif.drawing_id)
    : null;
  const follows = store.user_follows || [];
  const outgoingFollow = follows.find(
    (f) => f.follower_id === notif.recipient_id && f.following_id === notif.actor_id
  );
  const incomingFollow = follows.find(
    (f) => f.follower_id === notif.actor_id && f.following_id === notif.recipient_id
  );
  const actorFollowStatus = outgoingFollow ? outgoingFollow.status || 'accepted' : 'none';
  const actorIsFollowing = actorFollowStatus === 'accepted';
  const actorIsFollowedBy = Boolean(incomingFollow && (incomingFollow.status || 'accepted') === 'accepted');
  const incomingFollowRequest = Boolean(incomingFollow && incomingFollow.status === 'pending');

  return {
    ...notif,
    message: MESSAGE_BY_TYPE[notif.type] || 'interacted with your content',
    actor_name: actor ? actor.name : null,
    actor_username: actor ? actor.username || null : null,
    actor_avatar_url: actor ? actor.avatar_url : null,
    actor_is_following: actorIsFollowing,
    actor_follow_status: actorFollowStatus,
    actor_is_followed_by: actorIsFollowedBy,
    incoming_follow_request: incomingFollowRequest,
    post_image_url: post ? post.post_image_url : null,
    drawing_title: drawing ? drawing.title : null,
    drawing_thumbnail_url: drawing ? drawing.thumbnail_url : null,
  };
}

function formatPgNotification(row) {
  return {
    ...row,
    message: MESSAGE_BY_TYPE[row.type] || 'interacted with your content',
    actor_is_following: Boolean(row.actor_is_following),
    actor_follow_status: row.actor_follow_status || 'none',
    actor_is_followed_by: Boolean(row.actor_is_followed_by),
    incoming_follow_request: Boolean(row.incoming_follow_request),
    is_read: Boolean(row.is_read),
  };
}

async function resolveActorName(actorId) {
  const numActor = Number(actorId);
  if (db.getMode() === 'postgres') {
    const { rows } = await db.getPool().query('SELECT name FROM users WHERE id = $1', [numActor]);
    return rows[0] ? rows[0].name : 'Someone';
  }
  const user = (db.getJsonStore().users || []).find((u) => u.id === numActor);
  return user ? user.name : 'Someone';
}

async function createNotification({
  recipientId,
  actorId,
  type,
  postId = null,
  drawingId = null,
  commentId = null,
  previewText = null,
}) {
  const numRecipient = Number(recipientId);
  const numActor = Number(actorId);
  if (!numRecipient || !numActor || numRecipient === numActor) return null;
  if (!MESSAGE_BY_TYPE[type]) return null;

  const numPostId = postId ? Number(postId) : null;
  const numDrawingId = drawingId ? Number(drawingId) : null;
  const numCommentId = commentId ? Number(commentId) : null;
  const trimmedPreview = previewText ? String(previewText).trim().slice(0, 120) : null;

  if (db.getMode() === 'postgres') {
    if (LIKE_TYPES.has(type)) {
      const existing = await db.getPool().query(
        `SELECT id FROM notifications
         WHERE recipient_id = $1 AND actor_id = $2 AND type = $3
           AND post_id IS NOT DISTINCT FROM $4
           AND comment_id IS NOT DISTINCT FROM $5
         LIMIT 1`,
        [numRecipient, numActor, type, numPostId, numCommentId]
      );
      if (existing.rowCount > 0) {
        const { rows } = await db.getPool().query(
          `UPDATE notifications
           SET is_read = false, created_at = CURRENT_TIMESTAMP, preview_text = COALESCE($2, preview_text)
           WHERE id = $1
           RETURNING *`,
          [existing.rows[0].id, trimmedPreview]
        );
        await sendNotificationPush({ notification: rows[0], resolveActorName });
        return rows[0];
      }
    }

    const { rows } = await db.getPool().query(
      `INSERT INTO notifications (recipient_id, actor_id, type, post_id, drawing_id, comment_id, preview_text)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [numRecipient, numActor, type, numPostId, numDrawingId, numCommentId, trimmedPreview]
    );
    await sendNotificationPush({ notification: rows[0], resolveActorName });
    return rows[0];
  }

  const store = db.getJsonStore();
  ensureJsonCollections(store);
  const now = new Date().toISOString();

  if (LIKE_TYPES.has(type)) {
    const existing = store.notifications.find(
      (n) =>
        n.recipient_id === numRecipient &&
        n.actor_id === numActor &&
        n.type === type &&
        (n.post_id || null) === numPostId &&
        (n.comment_id || null) === numCommentId
    );
    if (existing) {
      existing.is_read = false;
      existing.created_at = now;
      if (trimmedPreview) existing.preview_text = trimmedPreview;
      db.saveJsonStore();
      await sendNotificationPush({ notification: existing, resolveActorName });
      return existing;
    }
  }

  store.counters.notifications += 1;
  const notif = {
    id: store.counters.notifications,
    recipient_id: numRecipient,
    actor_id: numActor,
    type,
    post_id: numPostId,
    drawing_id: numDrawingId,
    comment_id: numCommentId,
    preview_text: trimmedPreview,
    is_read: false,
    created_at: now,
  };
  store.notifications.push(notif);
  db.saveJsonStore();
  await sendNotificationPush({ notification: notif, resolveActorName });
  return notif;
}

async function removeLikeNotification({ recipientId, actorId, type, postId = null, commentId = null }) {
  const numRecipient = Number(recipientId);
  const numActor = Number(actorId);
  if (!numRecipient || !numActor || numRecipient === numActor) return;

  const numPostId = postId ? Number(postId) : null;
  const numCommentId = commentId ? Number(commentId) : null;

  if (db.getMode() === 'postgres') {
    await db.getPool().query(
      `DELETE FROM notifications
       WHERE recipient_id = $1 AND actor_id = $2 AND type = $3
         AND post_id IS NOT DISTINCT FROM $4
         AND comment_id IS NOT DISTINCT FROM $5`,
      [numRecipient, numActor, type, numPostId, numCommentId]
    );
    return;
  }

  const store = db.getJsonStore();
  ensureJsonCollections(store);
  const before = store.notifications.length;
  store.notifications = store.notifications.filter(
    (n) =>
      !(
        n.recipient_id === numRecipient &&
        n.actor_id === numActor &&
        n.type === type &&
        (n.post_id || null) === numPostId &&
        (n.comment_id || null) === numCommentId
      )
  );
  if (store.notifications.length !== before) {
    db.saveJsonStore();
  }
}

async function listForUser(userId, { limit = 30, offset = 0, unreadOnly = false } = {}) {
  const numUserId = Number(userId);
  const safePagination = parsePagination({ limit, offset }, { defaultLimit: 30, maxLimit: 100 });

  if (db.getMode() === 'postgres') {
    const unreadFilter = unreadOnly ? 'AND n.is_read = false' : '';
    const [rowsRes, countRes, unreadRes] = await Promise.all([
      db.getPool().query(
        `SELECT n.*,
                u.name AS actor_name,
                u.username AS actor_username,
                u.avatar_url AS actor_avatar_url,
                EXISTS (
                  SELECT 1 FROM user_follows uf
                  WHERE uf.follower_id = n.recipient_id AND uf.following_id = n.actor_id AND uf.status = 'accepted'
                ) AS actor_is_following,
                COALESCE(
                  (SELECT uf.status FROM user_follows uf
                   WHERE uf.follower_id = n.recipient_id AND uf.following_id = n.actor_id
                   LIMIT 1),
                  'none'
                ) AS actor_follow_status,
                EXISTS (
                  SELECT 1 FROM user_follows uf
                  WHERE uf.follower_id = n.actor_id AND uf.following_id = n.recipient_id AND uf.status = 'accepted'
                ) AS actor_is_followed_by,
                EXISTS (
                  SELECT 1 FROM user_follows uf
                  WHERE uf.follower_id = n.actor_id AND uf.following_id = n.recipient_id AND uf.status = 'pending'
                ) AS incoming_follow_request,
                p.post_image_url AS post_image_url,
                d.title AS drawing_title,
                d.thumbnail_url AS drawing_thumbnail_url
         FROM notifications n
         JOIN users u ON u.id = n.actor_id
         LEFT JOIN posts p ON p.id = n.post_id
         LEFT JOIN drawings d ON d.id = n.drawing_id
         WHERE n.recipient_id = $1 ${unreadFilter}
         ORDER BY n.created_at DESC, n.id DESC
         LIMIT $2 OFFSET $3`,
        [numUserId, safePagination.limit, safePagination.offset]
      ),
      db.getPool().query(
        `SELECT COUNT(*)::int AS total
         FROM notifications n
         WHERE n.recipient_id = $1 ${unreadFilter}`,
        [numUserId]
      ),
      db.getPool().query(
        'SELECT COUNT(*)::int AS unread_count FROM notifications WHERE recipient_id = $1 AND is_read = false',
        [numUserId]
      ),
    ]);

    return {
      notifications: rowsRes.rows.map(formatPgNotification),
      unread_count: unreadRes.rows[0].unread_count,
      total: countRes.rows[0].total,
      limit: safePagination.limit,
      offset: safePagination.offset,
    };
  }

  const store = db.getJsonStore();
  ensureJsonCollections(store);
  const allForUser = store.notifications
    .filter((n) => n.recipient_id === numUserId)
    .sort((a, b) => b.id - a.id);

  const unreadCount = allForUser.filter((n) => !n.is_read).length;
  const filtered = unreadOnly ? allForUser.filter((n) => !n.is_read) : allForUser;

  return {
    notifications: filtered
      .slice(safePagination.offset, safePagination.offset + safePagination.limit)
      .map((n) => formatJsonNotification(n, store)),
    unread_count: unreadCount,
    total: filtered.length,
    limit: safePagination.limit,
    offset: safePagination.offset,
  };
}

async function getUnreadCount(userId) {
  const numUserId = Number(userId);
  if (db.getMode() === 'postgres') {
    const { rows } = await db.getPool().query(
      'SELECT COUNT(*)::int AS unread_count FROM notifications WHERE recipient_id = $1 AND is_read = false',
      [numUserId]
    );
    return rows[0].unread_count;
  }

  const store = db.getJsonStore();
  ensureJsonCollections(store);
  return store.notifications.filter((n) => n.recipient_id === numUserId && !n.is_read).length;
}

async function markRead(userId, notificationId = null) {
  const numUserId = Number(userId);
  const numNotifId =
    notificationId !== null && notificationId !== undefined && notificationId !== ''
      ? parsePositiveInt(notificationId, 'notification_id')
      : null;

  if (db.getMode() === 'postgres') {
    let updatedCount;
    if (numNotifId) {
      const res = await db.getPool().query(
        'UPDATE notifications SET is_read = true WHERE id = $1 AND recipient_id = $2',
        [numNotifId, numUserId]
      );
      if (res.rowCount === 0) {
        const exists = await db.getPool().query(
          'SELECT id FROM notifications WHERE id = $1 AND recipient_id = $2',
          [numNotifId, numUserId]
        );
        if (exists.rowCount === 0) return null;
      }
      updatedCount = res.rowCount;
    } else {
      const res = await db.getPool().query(
        'UPDATE notifications SET is_read = true WHERE recipient_id = $1 AND is_read = false',
        [numUserId]
      );
      updatedCount = res.rowCount;
    }
    const unread_count = await getUnreadCount(numUserId);
    return { updated_count: updatedCount, unread_count };
  }

  const store = db.getJsonStore();
  ensureJsonCollections(store);
  let updatedCount = 0;

  if (numNotifId) {
    const notif = store.notifications.find(
      (n) => n.id === numNotifId && n.recipient_id === numUserId
    );
    if (!notif) return null;
    if (!notif.is_read) {
      notif.is_read = true;
      updatedCount = 1;
    }
  } else {
    for (const n of store.notifications) {
      if (n.recipient_id === numUserId && !n.is_read) {
        n.is_read = true;
        updatedCount += 1;
      }
    }
  }

  if (updatedCount > 0) db.saveJsonStore();
  const unread_count = store.notifications.filter(
    (n) => n.recipient_id === numUserId && !n.is_read
  ).length;
  return { updated_count: updatedCount, unread_count };
}

module.exports = {
  createNotification,
  removeLikeNotification,
  listForUser,
  getUnreadCount,
  markRead,
  ensureJsonCollections,
};
