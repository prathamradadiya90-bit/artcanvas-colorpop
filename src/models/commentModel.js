const db = require('../config/db');
const { parsePositiveInt, parsePagination } = require('../utils/params');
const notificationModel = require('./notificationModel');

const TARGET_CONFIG = {
  drawing: {
    table: 'drawings',
    storeKey: 'drawings',
    requireActive: true,
    idParam: 'drawing_id',
  },
  post: {
    table: 'posts',
    storeKey: 'posts',
    requireActive: false,
    idParam: 'post_id',
  },
};

function getTargetConfig(targetType) {
  const cfg = TARGET_CONFIG[targetType];
  if (!cfg) {
    const err = new Error(`Unsupported comment target_type: ${targetType}`);
    err.statusCode = 400;
    throw err;
  }
  return cfg;
}

function ensureJsonCollections(store) {
  store.comments = store.comments || [];
  store.comment_likes = store.comment_likes || [];
  store.counters = store.counters || {};
  store.counters.comments = store.counters.comments || 0;
  store.counters.comment_likes = store.counters.comment_likes || 0;
}

function formatJsonComment(comment, store, currentUserId) {
  const user = store.users.find((u) => u.id === comment.user_id);
  const uid = currentUserId ? Number(currentUserId) : null;
  const isLiked = uid
    ? store.comment_likes.some((l) => l.comment_id === comment.id && l.user_id === uid)
    : false;

  return {
    ...comment,
    parent_comment_id: comment.parent_comment_id || null,
    likes_count: comment.likes_count || 0,
    replies_count: comment.replies_count || 0,
    user_name: user ? user.name : null,
    username: user ? user.username || null : null,
    user_avatar_url: user ? user.avatar_url : null,
    is_liked: isLiked,
    is_owner: uid ? comment.user_id === uid : false,
  };
}

function normalizePgCommentRow(row) {
  return {
    ...row,
    parent_comment_id: row.parent_comment_id || null,
    likes_count: Number(row.likes_count || 0),
    replies_count: Number(row.replies_count || 0),
    is_liked: Boolean(row.is_liked),
    is_owner: Boolean(row.is_owner),
  };
}

function findJsonTarget(store, cfg, numTargetId) {
  const list = store[cfg.storeKey] || [];
  const item = list.find((entry) => entry.id === numTargetId);
  if (!item) return null;
  if (cfg.requireActive && !item.is_active) return null;
  return item;
}

async function getRecentRepliesByParents({ parentIds, currentUserId = null, previewLimit = 2 }) {
  const ids = [...new Set((parentIds || []).map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0))];
  const resultMap = new Map();
  if (ids.length === 0) return resultMap;

  const safePreview = Math.max(1, Math.min(Number(previewLimit) || 2, 10));
  const uid = currentUserId ? Number(currentUserId) : null;

  if (db.getMode() === 'postgres') {
    const { rows } = await db.getPool().query(
      `SELECT id, target_type, target_id, user_id, parent_comment_id, content,
              likes_count, replies_count, created_at, updated_at,
              user_name, username, user_avatar_url, is_liked, is_owner
       FROM (
         SELECT c.*,
                u.name AS user_name,
                u.username AS username,
                u.avatar_url AS user_avatar_url,
                EXISTS (
                  SELECT 1 FROM comment_likes cl
                  WHERE cl.comment_id = c.id AND cl.user_id = $2
                ) AS is_liked,
                (c.user_id = $2) AS is_owner,
                ROW_NUMBER() OVER (PARTITION BY c.parent_comment_id ORDER BY c.created_at ASC, c.id ASC) AS rn
         FROM comments c
         JOIN users u ON u.id = c.user_id
         WHERE c.parent_comment_id = ANY($1::int[])
       ) ranked
       WHERE rn <= $3
       ORDER BY parent_comment_id ASC, created_at ASC, id ASC`,
      [ids, uid, safePreview]
    );

    for (const row of rows) {
      if (!resultMap.has(row.parent_comment_id)) resultMap.set(row.parent_comment_id, []);
      resultMap.get(row.parent_comment_id).push(normalizePgCommentRow(row));
    }
    return resultMap;
  }

  const store = db.getJsonStore();
  ensureJsonCollections(store);
  const idSet = new Set(ids);

  for (const c of store.comments) {
    if (!c.parent_comment_id || !idSet.has(c.parent_comment_id)) continue;
    const list = resultMap.get(c.parent_comment_id) || [];
    if (list.length < safePreview) {
      list.push(formatJsonComment(c, store, uid));
      resultMap.set(c.parent_comment_id, list);
    }
  }
  return resultMap;
}

async function listByTarget({ targetType, targetId, currentUserId = null, limit = 30, offset = 0 }) {
  const cfg = getTargetConfig(targetType);
  const numTargetId = parsePositiveInt(targetId, cfg.idParam);
  const safePagination = parsePagination({ limit, offset }, { defaultLimit: 30, maxLimit: 100 });
  const uid = currentUserId ? Number(currentUserId) : null;

  if (db.getMode() === 'postgres') {
    const activeClause = cfg.requireActive ? 'AND is_active = true' : '';
    const targetRes = await db.getPool().query(
      `SELECT id FROM ${cfg.table} WHERE id = $1 ${activeClause}`,
      [numTargetId]
    );
    if (targetRes.rowCount === 0) return null;

    const [rowsRes, countRes] = await Promise.all([
      db.getPool().query(
        `SELECT c.*,
                u.name AS user_name,
                u.username AS username,
                u.avatar_url AS user_avatar_url,
                EXISTS (
                  SELECT 1 FROM comment_likes cl
                  WHERE cl.comment_id = c.id AND cl.user_id = $3
                ) AS is_liked,
                (c.user_id = $3) AS is_owner
         FROM comments c
         JOIN users u ON u.id = c.user_id
         WHERE c.target_type = $1 AND c.target_id = $2 AND c.parent_comment_id IS NULL
         ORDER BY c.created_at DESC, c.id DESC
         LIMIT $4 OFFSET $5`,
        [targetType, numTargetId, uid, safePagination.limit, safePagination.offset]
      ),
      db.getPool().query(
        `SELECT COUNT(*)::int AS total
         FROM comments
         WHERE target_type = $1 AND target_id = $2 AND parent_comment_id IS NULL`,
        [targetType, numTargetId]
      ),
    ]);

    const comments = rowsRes.rows.map(normalizePgCommentRow);
    const repliesMap = await getRecentRepliesByParents({
      parentIds: comments.map((c) => c.id),
      currentUserId: uid,
    });

    return {
      comments: comments.map((c) => ({
        ...c,
        recent_replies: repliesMap.get(c.id) || [],
      })),
      total: countRes.rows[0].total,
      limit: safePagination.limit,
      offset: safePagination.offset,
    };
  }

  const store = db.getJsonStore();
  ensureJsonCollections(store);
  const target = findJsonTarget(store, cfg, numTargetId);
  if (!target) return null;

  const matching = store.comments
    .filter((c) => c.target_type === targetType && c.target_id === numTargetId && !c.parent_comment_id)
    .sort((a, b) => b.id - a.id);

  const paged = matching
    .slice(safePagination.offset, safePagination.offset + safePagination.limit)
    .map((c) => formatJsonComment(c, store, uid));

  const repliesMap = await getRecentRepliesByParents({
    parentIds: paged.map((c) => c.id),
    currentUserId: uid,
  });

  return {
    comments: paged.map((c) => ({
      ...c,
      recent_replies: repliesMap.get(c.id) || [],
    })),
    total: matching.length,
    limit: safePagination.limit,
    offset: safePagination.offset,
  };
}

async function listReplies({ targetType, targetId, commentId, currentUserId = null, limit = 30, offset = 0 }) {
  const cfg = getTargetConfig(targetType);
  const numTargetId = parsePositiveInt(targetId, cfg.idParam);
  const numCommentId = parsePositiveInt(commentId, 'comment_id');
  const safePagination = parsePagination({ limit, offset }, { defaultLimit: 30, maxLimit: 100 });
  const uid = currentUserId ? Number(currentUserId) : null;

  if (db.getMode() === 'postgres') {
    const parentRes = await db.getPool().query(
      'SELECT id FROM comments WHERE id = $1 AND target_type = $2 AND target_id = $3',
      [numCommentId, targetType, numTargetId]
    );
    if (parentRes.rowCount === 0) return null;

    const [rowsRes, countRes] = await Promise.all([
      db.getPool().query(
        `SELECT c.*,
                u.name AS user_name,
                u.username AS username,
                u.avatar_url AS user_avatar_url,
                EXISTS (
                  SELECT 1 FROM comment_likes cl
                  WHERE cl.comment_id = c.id AND cl.user_id = $2
                ) AS is_liked,
                (c.user_id = $2) AS is_owner
         FROM comments c
         JOIN users u ON u.id = c.user_id
         WHERE c.parent_comment_id = $1
         ORDER BY c.created_at ASC, c.id ASC
         LIMIT $3 OFFSET $4`,
        [numCommentId, uid, safePagination.limit, safePagination.offset]
      ),
      db.getPool().query(
        'SELECT COUNT(*)::int AS total FROM comments WHERE parent_comment_id = $1',
        [numCommentId]
      ),
    ]);

    return {
      parent_comment_id: numCommentId,
      replies: rowsRes.rows.map(normalizePgCommentRow),
      total: countRes.rows[0].total,
      limit: safePagination.limit,
      offset: safePagination.offset,
    };
  }

  const store = db.getJsonStore();
  ensureJsonCollections(store);
  const parent = store.comments.find(
    (c) => c.id === numCommentId && c.target_type === targetType && c.target_id === numTargetId
  );
  if (!parent) return null;

  const matching = store.comments
    .filter((c) => c.parent_comment_id === numCommentId)
    .sort((a, b) => a.id - b.id);

  return {
    parent_comment_id: numCommentId,
    replies: matching
      .slice(safePagination.offset, safePagination.offset + safePagination.limit)
      .map((c) => formatJsonComment(c, store, uid)),
    total: matching.length,
    limit: safePagination.limit,
    offset: safePagination.offset,
  };
}

async function getRecentByTargets({ targetType, targetIds, currentUserId = null, previewLimit = 3 }) {
  getTargetConfig(targetType);
  const ids = [...new Set((targetIds || []).map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0))];
  const resultMap = new Map();
  if (ids.length === 0) return resultMap;

  const safePreview = Math.max(1, Math.min(Number(previewLimit) || 3, 10));
  const uid = currentUserId ? Number(currentUserId) : null;

  if (db.getMode() === 'postgres') {
    const { rows } = await db.getPool().query(
      `SELECT id, target_type, target_id, user_id, parent_comment_id, content,
              likes_count, replies_count, created_at, updated_at,
              user_name, username, user_avatar_url, is_liked, is_owner
       FROM (
         SELECT c.*,
                u.name AS user_name,
                u.username AS username,
                u.avatar_url AS user_avatar_url,
                EXISTS (
                  SELECT 1 FROM comment_likes cl
                  WHERE cl.comment_id = c.id AND cl.user_id = $3
                ) AS is_liked,
                (c.user_id = $3) AS is_owner,
                ROW_NUMBER() OVER (PARTITION BY c.target_id ORDER BY c.created_at DESC, c.id DESC) AS rn
         FROM comments c
         JOIN users u ON u.id = c.user_id
         WHERE c.target_type = $1 AND c.target_id = ANY($2::int[]) AND c.parent_comment_id IS NULL
       ) ranked
       WHERE rn <= $4
       ORDER BY target_id ASC, created_at DESC, id DESC`,
      [targetType, ids, uid, safePreview]
    );

    for (const row of rows) {
      if (!resultMap.has(row.target_id)) resultMap.set(row.target_id, []);
      resultMap.get(row.target_id).push(normalizePgCommentRow(row));
    }
    return resultMap;
  }

  const store = db.getJsonStore();
  ensureJsonCollections(store);
  const idSet = new Set(ids);

  for (let i = store.comments.length - 1; i >= 0; i -= 1) {
    const c = store.comments[i];
    if (c.target_type !== targetType || c.parent_comment_id || !idSet.has(c.target_id)) continue;
    const list = resultMap.get(c.target_id) || [];
    if (list.length < safePreview) {
      list.push(formatJsonComment(c, store, uid));
      resultMap.set(c.target_id, list);
    }
  }
  return resultMap;
}

async function create({ targetType, targetId, userId, content, parentCommentId = null }) {
  const cfg = getTargetConfig(targetType);
  const numTargetId = parsePositiveInt(targetId, cfg.idParam);
  const numUserId = Number(userId);
  const requestedParentId =
    parentCommentId !== undefined && parentCommentId !== null && parentCommentId !== ''
      ? parsePositiveInt(parentCommentId, 'parent_comment_id')
      : null;

  if (db.getMode() === 'postgres') {
    const client = await db.getPool().connect();
    try {
      await client.query('BEGIN');
      const activeClause = cfg.requireActive ? 'AND is_active = true' : '';
      const targetCols = targetType === 'post' ? 'id, user_id, drawing_id' : 'id';
      const targetCheck = await client.query(
        `SELECT ${targetCols} FROM ${cfg.table} WHERE id = $1 ${activeClause} FOR UPDATE`,
        [numTargetId]
      );
      if (targetCheck.rowCount === 0) {
        await client.query('ROLLBACK');
        return { notFound: 'target' };
      }
      const targetRow = targetCheck.rows[0];

      let rootParentId = null;
      let parentRepliesCount = null;
      let replyTargetUserId = null;
      if (requestedParentId) {
        const parentRes = await client.query(
          `SELECT id, user_id, parent_comment_id FROM comments
           WHERE id = $1 AND target_type = $2 AND target_id = $3
           FOR UPDATE`,
          [requestedParentId, targetType, numTargetId]
        );
        if (parentRes.rowCount === 0) {
          await client.query('ROLLBACK');
          return { notFound: 'parent' };
        }
        replyTargetUserId = parentRes.rows[0].user_id;
        rootParentId = parentRes.rows[0].parent_comment_id || parentRes.rows[0].id;
        const updatedParent = await client.query(
          `UPDATE comments SET replies_count = replies_count + 1
           WHERE id = $1
           RETURNING replies_count`,
          [rootParentId]
        );
        parentRepliesCount = updatedParent.rows[0].replies_count;
      }

      const inserted = await client.query(
        `INSERT INTO comments (target_type, target_id, user_id, parent_comment_id, content)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id`,
        [targetType, numTargetId, numUserId, rootParentId, content]
      );

      const updatedTarget = await client.query(
        `UPDATE ${cfg.table}
         SET comments_count = comments_count + 1
         WHERE id = $1
         RETURNING comments_count`,
        [numTargetId]
      );

      const commentRes = await client.query(
        `SELECT c.*,
                u.name AS user_name,
                u.username AS username,
                u.avatar_url AS user_avatar_url,
                false AS is_liked,
                true AS is_owner
         FROM comments c
         JOIN users u ON u.id = c.user_id
         WHERE c.id = $1`,
        [inserted.rows[0].id]
      );

      await client.query('COMMIT');
      const createdComment = normalizePgCommentRow(commentRes.rows[0]);
      if (targetType === 'post') {
        await notificationModel.createNotification({
          recipientId: targetRow.user_id,
          actorId: numUserId,
          type: 'post_comment',
          postId: numTargetId,
          drawingId: targetRow.drawing_id,
          commentId: createdComment.id,
          previewText: content,
        });
      }
      if (replyTargetUserId && (!targetRow.user_id || replyTargetUserId !== targetRow.user_id)) {
        await notificationModel.createNotification({
          recipientId: replyTargetUserId,
          actorId: numUserId,
          type: 'comment_reply',
          postId: targetType === 'post' ? numTargetId : null,
          drawingId: targetType === 'drawing' ? numTargetId : targetRow.drawing_id || null,
          commentId: createdComment.id,
          previewText: content,
        });
      }
      return {
        comment: createdComment,
        comments_count: updatedTarget.rows[0].comments_count,
        ...(parentRepliesCount !== null ? { parent_replies_count: parentRepliesCount } : {}),
      };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  const store = db.getJsonStore();
  ensureJsonCollections(store);
  const target = findJsonTarget(store, cfg, numTargetId);
  if (!target) return { notFound: 'target' };

  let rootParent = null;
  let replyTargetUserId = null;
  if (requestedParentId) {
    const parent = store.comments.find(
      (c) => c.id === requestedParentId && c.target_type === targetType && c.target_id === numTargetId
    );
    if (!parent) return { notFound: 'parent' };
    replyTargetUserId = parent.user_id;
    rootParent = parent.parent_comment_id
      ? store.comments.find((c) => c.id === parent.parent_comment_id) || parent
      : parent;
    rootParent.replies_count = (rootParent.replies_count || 0) + 1;
  }

  store.counters.comments += 1;
  const now = new Date().toISOString();
  const comment = {
    id: store.counters.comments,
    target_type: targetType,
    target_id: numTargetId,
    user_id: numUserId,
    parent_comment_id: rootParent ? rootParent.id : null,
    content,
    likes_count: 0,
    replies_count: 0,
    created_at: now,
    updated_at: now,
  };
  store.comments.push(comment);
  target.comments_count = (target.comments_count || 0) + 1;
  db.saveJsonStore();

  if (targetType === 'post') {
    await notificationModel.createNotification({
      recipientId: target.user_id,
      actorId: numUserId,
      type: 'post_comment',
      postId: numTargetId,
      drawingId: target.drawing_id,
      commentId: comment.id,
      previewText: content,
    });
  }
  if (replyTargetUserId && (!target.user_id || replyTargetUserId !== target.user_id)) {
    await notificationModel.createNotification({
      recipientId: replyTargetUserId,
      actorId: numUserId,
      type: 'comment_reply',
      postId: targetType === 'post' ? numTargetId : null,
      drawingId: targetType === 'drawing' ? numTargetId : target.drawing_id || null,
      commentId: comment.id,
      previewText: content,
    });
  }

  return {
    comment: formatJsonComment(comment, store, numUserId),
    comments_count: target.comments_count,
    ...(rootParent ? { parent_replies_count: rootParent.replies_count } : {}),
  };
}

async function removeOwned({ targetType, targetId, commentId, userId }) {
  const cfg = getTargetConfig(targetType);
  const numTargetId = parsePositiveInt(targetId, cfg.idParam);
  const numCommentId = parsePositiveInt(commentId, 'comment_id');
  const numUserId = Number(userId);

  if (db.getMode() === 'postgres') {
    const client = await db.getPool().connect();
    try {
      await client.query('BEGIN');
      const existing = await client.query(
        `SELECT id, user_id, parent_comment_id, replies_count FROM comments
         WHERE id = $1 AND target_type = $2 AND target_id = $3
         FOR UPDATE`,
        [numCommentId, targetType, numTargetId]
      );
      if (existing.rowCount === 0) {
        await client.query('ROLLBACK');
        return { status: 'not_found' };
      }
      if (existing.rows[0].user_id !== numUserId) {
        await client.query('ROLLBACK');
        return { status: 'forbidden' };
      }

      const row = existing.rows[0];
      const deletedCount = row.parent_comment_id ? 1 : 1 + Number(row.replies_count || 0);

      await client.query('DELETE FROM comments WHERE id = $1', [numCommentId]);

      if (row.parent_comment_id) {
        await client.query(
          'UPDATE comments SET replies_count = GREATEST(replies_count - 1, 0) WHERE id = $1',
          [row.parent_comment_id]
        );
      }

      const updatedTarget = await client.query(
        `UPDATE ${cfg.table}
         SET comments_count = GREATEST(comments_count - $2, 0)
         WHERE id = $1
         RETURNING comments_count`,
        [numTargetId, deletedCount]
      );

      await client.query('COMMIT');
      return {
        status: 'deleted',
        comments_count: updatedTarget.rows[0] ? updatedTarget.rows[0].comments_count : 0,
      };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  const store = db.getJsonStore();
  ensureJsonCollections(store);
  const comment = store.comments.find(
    (c) => c.id === numCommentId && c.target_type === targetType && c.target_id === numTargetId
  );
  if (!comment) return { status: 'not_found' };
  if (comment.user_id !== numUserId) return { status: 'forbidden' };

  const removedIds = new Set([numCommentId]);
  if (!comment.parent_comment_id) {
    for (const c of store.comments) {
      if (c.parent_comment_id === numCommentId) {
        removedIds.add(c.id);
      }
    }
  } else {
    const parent = store.comments.find((c) => c.id === comment.parent_comment_id);
    if (parent) {
      parent.replies_count = Math.max(0, (parent.replies_count || 0) - 1);
    }
  }

  store.comments = store.comments.filter((c) => !removedIds.has(c.id));
  store.comment_likes = store.comment_likes.filter((l) => !removedIds.has(l.comment_id));
  store.notifications = (store.notifications || []).filter((n) => !removedIds.has(n.comment_id));

  const list = store[cfg.storeKey] || [];
  const target = list.find((entry) => entry.id === numTargetId);
  if (target) {
    target.comments_count = Math.max(0, (target.comments_count || 0) - removedIds.size);
  }
  db.saveJsonStore();

  return {
    status: 'deleted',
    comments_count: target ? target.comments_count : 0,
  };
}

async function toggleLike({ targetType, targetId, commentId, userId }) {
  const cfg = getTargetConfig(targetType);
  const numTargetId = parsePositiveInt(targetId, cfg.idParam);
  const numCommentId = parsePositiveInt(commentId, 'comment_id');
  const numUserId = Number(userId);

  if (db.getMode() === 'postgres') {
    const client = await db.getPool().connect();
    try {
      await client.query('BEGIN');
      const commentCheck = await client.query(
        `SELECT id, user_id, content FROM comments
         WHERE id = $1 AND target_type = $2 AND target_id = $3
         FOR UPDATE`,
        [numCommentId, targetType, numTargetId]
      );
      if (commentCheck.rowCount === 0) {
        await client.query('ROLLBACK');
        return null;
      }
      const commentRow = commentCheck.rows[0];

      const deleted = await client.query(
        'DELETE FROM comment_likes WHERE comment_id = $1 AND user_id = $2',
        [numCommentId, numUserId]
      );

      let liked;
      let updated;
      if (deleted.rowCount > 0) {
        liked = false;
        updated = await client.query(
          'UPDATE comments SET likes_count = GREATEST(likes_count - 1, 0) WHERE id = $1 RETURNING likes_count',
          [numCommentId]
        );
      } else {
        liked = true;
        await client.query(
          'INSERT INTO comment_likes (user_id, comment_id) VALUES ($1, $2)',
          [numUserId, numCommentId]
        );
        updated = await client.query(
          'UPDATE comments SET likes_count = likes_count + 1 WHERE id = $1 RETURNING likes_count',
          [numCommentId]
        );
      }

      await client.query('COMMIT');
      if (liked) {
        await notificationModel.createNotification({
          recipientId: commentRow.user_id,
          actorId: numUserId,
          type: 'comment_like',
          postId: targetType === 'post' ? numTargetId : null,
          drawingId: targetType === 'drawing' ? numTargetId : null,
          commentId: numCommentId,
          previewText: commentRow.content,
        });
      } else {
        await notificationModel.removeLikeNotification({
          recipientId: commentRow.user_id,
          actorId: numUserId,
          type: 'comment_like',
          postId: targetType === 'post' ? numTargetId : null,
          commentId: numCommentId,
        });
      }
      return {
        comment_id: numCommentId,
        liked,
        likes_count: updated.rows[0].likes_count,
      };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  const store = db.getJsonStore();
  ensureJsonCollections(store);
  const comment = store.comments.find(
    (c) => c.id === numCommentId && c.target_type === targetType && c.target_id === numTargetId
  );
  if (!comment) return null;

  const existingIdx = store.comment_likes.findIndex(
    (l) => l.comment_id === numCommentId && l.user_id === numUserId
  );

  let liked;
  if (existingIdx !== -1) {
    store.comment_likes.splice(existingIdx, 1);
    comment.likes_count = Math.max(0, (comment.likes_count || 0) - 1);
    liked = false;
  } else {
    store.counters.comment_likes += 1;
    store.comment_likes.push({
      id: store.counters.comment_likes,
      user_id: numUserId,
      comment_id: numCommentId,
      created_at: new Date().toISOString(),
    });
    comment.likes_count = (comment.likes_count || 0) + 1;
    liked = true;
  }
  db.saveJsonStore();

  if (liked) {
    await notificationModel.createNotification({
      recipientId: comment.user_id,
      actorId: numUserId,
      type: 'comment_like',
      postId: targetType === 'post' ? numTargetId : null,
      drawingId: targetType === 'drawing' ? numTargetId : null,
      commentId: numCommentId,
      previewText: comment.content,
    });
  } else {
    await notificationModel.removeLikeNotification({
      recipientId: comment.user_id,
      actorId: numUserId,
      type: 'comment_like',
      postId: targetType === 'post' ? numTargetId : null,
      commentId: numCommentId,
    });
  }

  return {
    comment_id: numCommentId,
    liked,
    likes_count: comment.likes_count,
  };
}

module.exports = {
  listByTarget,
  listReplies,
  getRecentByTargets,
  create,
  removeOwned,
  toggleLike,
  ensureJsonCollections,
};
