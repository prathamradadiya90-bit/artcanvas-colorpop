const db = require('../config/db');
const { parsePositiveInt, parsePagination } = require('../utils/params');

function ensureJsonCollections(store) {
  store.posts = store.posts || [];
  store.post_likes = store.post_likes || [];
  store.counters.posts = store.counters.posts || 0;
  store.counters.post_likes = store.counters.post_likes || 0;
}

function enrichJsonPost(post, store, currentUserId) {
  const user = store.users.find((u) => u.id === post.user_id);
  const drawing = store.drawings.find((d) => d.id === post.drawing_id);
  const cat = drawing ? store.categories.find((c) => c.id === drawing.category_id) : null;
  const isLiked = currentUserId
    ? store.post_likes.some((l) => l.post_id === post.id && l.user_id === Number(currentUserId))
    : false;

  return {
    ...post,
    user_name: user ? user.name : null,
    user_avatar_url: user ? user.avatar_url : null,
    drawing_title: drawing ? drawing.title : null,
    category_name: cat ? cat.name : null,
    is_liked: isLiked,
  };
}

async function create({ userId, drawingId, postImageUrl, caption = null }) {
  const numUserId = Number(userId);
  const numDrawingId = parsePositiveInt(drawingId, 'drawing_id');

  if (db.getMode() === 'postgres') {
    const { rows } = await db.getPool().query(
      `INSERT INTO posts (user_id, drawing_id, post_image_url, caption)
       VALUES ($1, $2, $3, $4)
       RETURNING id`,
      [numUserId, numDrawingId, postImageUrl, caption]
    );
    return findById(rows[0].id, numUserId);
  }

  const store = db.getJsonStore();
  ensureJsonCollections(store);
  store.counters.posts += 1;
  const post = {
    id: store.counters.posts,
    user_id: numUserId,
    drawing_id: numDrawingId,
    post_image_url: postImageUrl,
    caption,
    like_count: 0,
    created_at: new Date().toISOString(),
  };
  store.posts.push(post);
  db.saveJsonStore();
  return enrichJsonPost(post, store, numUserId);
}

async function findAll({
  userId,
  drawingId,
  excludeUserId = null,
  currentUserId = null,
  sort = 'latest',
  limit = 30,
  offset = 0,
} = {}) {
  const safePagination = parsePagination({ limit, offset }, { defaultLimit: 30, maxLimit: 100 });
  const filterUserId = userId !== undefined && userId !== '' ? parsePositiveInt(userId, 'user_id') : null;
  const filterDrawingId = drawingId !== undefined && drawingId !== '' ? parsePositiveInt(drawingId, 'drawing_id') : null;
  const safeExcludeUserId = excludeUserId ? Number(excludeUserId) : null;

  if (db.getMode() === 'postgres') {
    const conditions = [];
    const values = [];
    let idx = 1;

    const currentUidIdx = idx++;
    values.push(currentUserId ? Number(currentUserId) : null);

    if (filterUserId) {
      conditions.push(`p.user_id = $${idx++}`);
      values.push(filterUserId);
    }
    if (filterDrawingId) {
      conditions.push(`p.drawing_id = $${idx++}`);
      values.push(filterDrawingId);
    }
    if (safeExcludeUserId) {
      conditions.push(`p.user_id <> $${idx++}`);
      values.push(safeExcludeUserId);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const orderBy =
      sort === 'popular'
        ? 'ORDER BY p.like_count DESC, p.created_at DESC'
        : 'ORDER BY p.created_at DESC, p.id DESC';

    values.push(safePagination.limit);
    const limitIdx = idx++;
    values.push(safePagination.offset);
    const offsetIdx = idx++;

    const { rows } = await db.getPool().query(
      `SELECT p.*,
              u.name AS user_name,
              u.avatar_url AS user_avatar_url,
              d.title AS drawing_title,
              c.name AS category_name,
              EXISTS (
                SELECT 1 FROM post_likes pl
                WHERE pl.post_id = p.id AND pl.user_id = $${currentUidIdx}
              ) AS is_liked
       FROM posts p
       JOIN users u ON u.id = p.user_id
       JOIN drawings d ON d.id = p.drawing_id
       JOIN categories c ON c.id = d.category_id
       ${where}
       ${orderBy}
       LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
      values
    );
    return rows;
  }

  const store = db.getJsonStore();
  ensureJsonCollections(store);
  let items = store.posts;
  if (filterUserId) {
    items = items.filter((p) => p.user_id === filterUserId);
  }
  if (filterDrawingId) {
    items = items.filter((p) => p.drawing_id === filterDrawingId);
  }
  if (safeExcludeUserId) {
    items = items.filter((p) => p.user_id !== safeExcludeUserId);
  }
  items = items.slice().sort((a, b) => {
    if (sort === 'popular') {
      return b.like_count - a.like_count || b.id - a.id;
    }
    return b.id - a.id;
  });

  return items
    .slice(safePagination.offset, safePagination.offset + safePagination.limit)
    .map((p) => enrichJsonPost(p, store, currentUserId));
}

async function findById(id, currentUserId = null) {
  const numId = parsePositiveInt(id, 'post_id');
  if (db.getMode() === 'postgres') {
    const { rows } = await db.getPool().query(
      `SELECT p.*,
              u.name AS user_name,
              u.avatar_url AS user_avatar_url,
              d.title AS drawing_title,
              c.name AS category_name,
              EXISTS (
                SELECT 1 FROM post_likes pl
                WHERE pl.post_id = p.id AND pl.user_id = $2
              ) AS is_liked
       FROM posts p
       JOIN users u ON u.id = p.user_id
       JOIN drawings d ON d.id = p.drawing_id
       JOIN categories c ON c.id = d.category_id
       WHERE p.id = $1`,
      [numId, currentUserId ? Number(currentUserId) : null]
    );
    return rows[0] || null;
  }

  const store = db.getJsonStore();
  ensureJsonCollections(store);
  const post = store.posts.find((p) => p.id === numId);
  return post ? enrichJsonPost(post, store, currentUserId) : null;
}

async function removeOwned(id, userId) {
  const numId = parsePositiveInt(id, 'post_id');
  const numUserId = Number(userId);

  if (db.getMode() === 'postgres') {
    const { rowCount } = await db.getPool().query(
      'DELETE FROM posts WHERE id = $1 AND user_id = $2',
      [numId, numUserId]
    );
    return rowCount > 0;
  }

  const store = db.getJsonStore();
  ensureJsonCollections(store);
  const idx = store.posts.findIndex((p) => p.id === numId && p.user_id === numUserId);
  if (idx === -1) return false;
  store.posts.splice(idx, 1);
  store.post_likes = store.post_likes.filter((l) => l.post_id !== numId);
  db.saveJsonStore();
  return true;
}

async function toggleLike(postId, userId) {
  const numPostId = parsePositiveInt(postId, 'post_id');
  const numUserId = Number(userId);

  if (db.getMode() === 'postgres') {
    const client = await db.getPool().connect();
    try {
      await client.query('BEGIN');
      const postCheck = await client.query('SELECT id FROM posts WHERE id = $1 FOR UPDATE', [numPostId]);
      if (postCheck.rowCount === 0) {
        await client.query('ROLLBACK');
        return null;
      }

      const deleted = await client.query(
        'DELETE FROM post_likes WHERE post_id = $1 AND user_id = $2',
        [numPostId, numUserId]
      );

      let liked;
      let updated;
      if (deleted.rowCount > 0) {
        liked = false;
        updated = await client.query(
          'UPDATE posts SET like_count = GREATEST(like_count - 1, 0) WHERE id = $1 RETURNING like_count',
          [numPostId]
        );
      } else {
        liked = true;
        await client.query(
          'INSERT INTO post_likes (user_id, post_id) VALUES ($1, $2)',
          [numUserId, numPostId]
        );
        updated = await client.query(
          'UPDATE posts SET like_count = like_count + 1 WHERE id = $1 RETURNING like_count',
          [numPostId]
        );
      }

      await client.query('COMMIT');
      return { post_id: numPostId, liked, like_count: updated.rows[0].like_count };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  const store = db.getJsonStore();
  ensureJsonCollections(store);
  const post = store.posts.find((p) => p.id === numPostId);
  if (!post) return null;

  const existingIdx = store.post_likes.findIndex(
    (l) => l.post_id === numPostId && l.user_id === numUserId
  );

  let liked;
  if (existingIdx !== -1) {
    store.post_likes.splice(existingIdx, 1);
    post.like_count = Math.max(0, post.like_count - 1);
    liked = false;
  } else {
    store.counters.post_likes += 1;
    store.post_likes.push({
      id: store.counters.post_likes,
      user_id: numUserId,
      post_id: numPostId,
      created_at: new Date().toISOString(),
    });
    post.like_count += 1;
    liked = true;
  }
  db.saveJsonStore();
  return { post_id: numPostId, liked, like_count: post.like_count };
}

module.exports = { create, findAll, findById, removeOwned, toggleLike };
