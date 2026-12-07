const db = require('../config/db');
const { parsePositiveInt, parsePagination } = require('../utils/params');
const postModel = require('./postModel');

function ensureJsonCollections(store) {
  store.post_inspirations = store.post_inspirations || [];
  store.counters = store.counters || {};
  store.counters.post_inspirations = store.counters.post_inspirations || 0;
}

async function listByUser({
  targetUserId,
  currentUserId = null,
  tab = 'all',
  limit = 30,
  offset = 0,
}) {
  const numTargetUserId = parsePositiveInt(targetUserId, 'user_id');
  const safePagination = parsePagination({ limit, offset }, { defaultLimit: 30, maxLimit: 100 });
  const uid = currentUserId ? Number(currentUserId) : null;

  if (db.getMode() === 'postgres') {
    const userRes = await db.getPool().query('SELECT id FROM users WHERE id = $1', [numTargetUserId]);
    if (userRes.rowCount === 0) return null;

    const popsFilter =
      tab === 'pops' ? 'AND p.has_timelapse = true AND p.timelapse_video_url IS NOT NULL' : '';

    const [rowsRes, countRes] = await Promise.all([
      db.getPool().query(
        `SELECT p.*,
                u.name AS user_name,
                u.username AS username,
                u.avatar_url AS user_avatar_url,
                COALESCE(d.title, CASE WHEN p.reference_image_url IS NOT NULL THEN 'Custom Reference' ELSE NULL END) AS drawing_title,
                COALESCE(d.thumbnail_url, p.reference_image_url) AS drawing_thumbnail_url,
                d.line_art_url AS drawing_line_art_url,
                COALESCE(d.reference_image_url, p.reference_image_url) AS drawing_reference_image_url,
                COALESCE(d.is_pro, false) AS drawing_is_pro,
                COALESCE(d.is_active, p.reference_image_url IS NOT NULL) AS drawing_is_active,
                d.category_id AS category_id,
                c.name AS category_name,
                c.slug AS category_slug,
                EXISTS (
                  SELECT 1 FROM post_likes pl
                  WHERE pl.post_id = p.id AND pl.user_id = $2
                ) AS is_liked,
                EXISTS (
                  SELECT 1 FROM post_inspirations pi2
                  WHERE pi2.post_id = p.id AND pi2.user_id = $2
                ) AS is_inspiration,
                pi.created_at AS saved_at
         FROM post_inspirations pi
         JOIN posts p ON p.id = pi.post_id
         JOIN users u ON u.id = p.user_id
         LEFT JOIN drawings d ON d.id = p.drawing_id
         LEFT JOIN categories c ON c.id = d.category_id
         WHERE pi.user_id = $1 ${popsFilter}
         ORDER BY pi.created_at DESC, pi.id DESC
         LIMIT $3 OFFSET $4`,
        [numTargetUserId, uid, safePagination.limit, safePagination.offset]
      ),
      db.getPool().query(
        `SELECT COUNT(*)::int AS total
         FROM post_inspirations pi
         JOIN posts p ON p.id = pi.post_id
         WHERE pi.user_id = $1 ${popsFilter}`,
        [numTargetUserId]
      ),
    ]);

    return {
      posts: rowsRes.rows,
      total: countRes.rows[0].total,
      limit: safePagination.limit,
      offset: safePagination.offset,
    };
  }

  const store = db.getJsonStore();
  ensureJsonCollections(store);
  postModel.ensureJsonCollections(store);
  const targetUser = (store.users || []).find((u) => u.id === numTargetUserId);
  if (!targetUser) return null;

  const matching = store.post_inspirations
    .filter((entry) => entry.user_id === numTargetUserId)
    .sort((a, b) => b.id - a.id)
    .map((entry) => {
      const post = store.posts.find((p) => p.id === entry.post_id);
      if (!post) return null;
      if (tab === 'pops' && !(post.has_timelapse && post.timelapse_video_url)) return null;
      return {
        ...postModel.enrichJsonPost(post, store, uid),
        saved_at: entry.created_at,
      };
    })
    .filter(Boolean);

  return {
    posts: matching.slice(safePagination.offset, safePagination.offset + safePagination.limit),
    total: matching.length,
    limit: safePagination.limit,
    offset: safePagination.offset,
  };
}

async function setSaved(userId, postId, shouldSave) {
  const numUserId = Number(userId);
  const numPostId = parsePositiveInt(postId, 'post_id');

  if (db.getMode() === 'postgres') {
    const postRes = await db.getPool().query('SELECT id FROM posts WHERE id = $1', [numPostId]);
    if (postRes.rowCount === 0) return null;

    if (shouldSave) {
      await db.getPool().query(
        `INSERT INTO post_inspirations (user_id, post_id)
         VALUES ($1, $2)
         ON CONFLICT (user_id, post_id) DO NOTHING`,
        [numUserId, numPostId]
      );
    } else {
      await db.getPool().query(
        'DELETE FROM post_inspirations WHERE user_id = $1 AND post_id = $2',
        [numUserId, numPostId]
      );
    }
    return { post_id: numPostId, saved: shouldSave, is_inspiration: shouldSave };
  }

  const store = db.getJsonStore();
  ensureJsonCollections(store);
  postModel.ensureJsonCollections(store);
  const post = store.posts.find((p) => p.id === numPostId);
  if (!post) return null;

  const existingIdx = store.post_inspirations.findIndex(
    (entry) => entry.user_id === numUserId && entry.post_id === numPostId
  );

  if (shouldSave && existingIdx === -1) {
    store.counters.post_inspirations += 1;
    store.post_inspirations.push({
      id: store.counters.post_inspirations,
      user_id: numUserId,
      post_id: numPostId,
      created_at: new Date().toISOString(),
    });
    db.saveJsonStore();
  } else if (!shouldSave && existingIdx !== -1) {
    store.post_inspirations.splice(existingIdx, 1);
    db.saveJsonStore();
  }

  return { post_id: numPostId, saved: shouldSave, is_inspiration: shouldSave };
}

async function toggle(userId, postId) {
  const numUserId = Number(userId);
  const numPostId = parsePositiveInt(postId, 'post_id');

  if (db.getMode() === 'postgres') {
    const postRes = await db.getPool().query('SELECT id FROM posts WHERE id = $1', [numPostId]);
    if (postRes.rowCount === 0) return null;

    const existing = await db.getPool().query(
      'SELECT id FROM post_inspirations WHERE user_id = $1 AND post_id = $2',
      [numUserId, numPostId]
    );
    return setSaved(numUserId, numPostId, existing.rowCount === 0);
  }

  const store = db.getJsonStore();
  ensureJsonCollections(store);
  const exists = store.post_inspirations.some(
    (entry) => entry.user_id === numUserId && entry.post_id === numPostId
  );
  return setSaved(numUserId, numPostId, !exists);
}

module.exports = {
  listByUser,
  setSaved,
  toggle,
  ensureJsonCollections,
};
