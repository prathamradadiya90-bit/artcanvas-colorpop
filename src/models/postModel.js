const db = require('../config/db');
const { parsePositiveInt, parsePagination } = require('../utils/params');
const notificationModel = require('./notificationModel');

function ensureJsonCollections(store) {
  store.posts = store.posts || [];
  store.post_likes = store.post_likes || [];
  store.post_inspirations = store.post_inspirations || [];
  store.post_reports = store.post_reports || [];
  store.comments = store.comments || [];
  store.counters.posts = store.counters.posts || 0;
  store.counters.post_likes = store.counters.post_likes || 0;
  store.counters.comments = store.counters.comments || 0;
}

function enrichJsonPost(post, store, currentUserId) {
  const user = store.users.find((u) => u.id === post.user_id);
  const drawing = post.drawing_id ? store.drawings.find((d) => d.id === post.drawing_id) : null;
  const cat = drawing ? store.categories.find((c) => c.id === drawing.category_id) : null;
  const uid = currentUserId ? Number(currentUserId) : null;
  const isLiked = uid
    ? store.post_likes.some((l) => l.post_id === post.id && l.user_id === uid)
    : false;
  const isInspiration = uid
    ? store.post_inspirations.some((pi) => pi.post_id === post.id && pi.user_id === uid)
    : false;
  const outgoingFollow = uid
    ? (store.user_follows || []).find((f) => f.follower_id === uid && f.following_id === post.user_id)
    : null;
  const authorFollowStatus = outgoingFollow ? outgoingFollow.status || 'accepted' : 'none';
  const refUrl = drawing ? drawing.reference_image_url : post.reference_image_url || null;

  return {
    ...post,
    timelapse_video_url: post.timelapse_video_url || null,
    has_timelapse: Boolean(post.has_timelapse && post.timelapse_video_url),
    colors_used: Array.isArray(post.colors_used) ? post.colors_used : [],
    tools_used: Array.isArray(post.tools_used) ? post.tools_used : [],
    plays_count: post.plays_count || 0,
    comments_count: post.comments_count || 0,
    user_name: user ? user.name : null,
    username: user ? user.username || null : null,
    user_avatar_url: user ? user.avatar_url : null,
    drawing_title: drawing ? drawing.title : refUrl ? 'Custom Reference' : null,
    drawing_thumbnail_url: drawing ? drawing.thumbnail_url : refUrl,
    drawing_line_art_url: drawing ? drawing.line_art_url : null,
    drawing_reference_image_url: refUrl,
    drawing_is_pro: drawing ? Boolean(drawing.is_pro) : false,
    drawing_is_active: drawing ? Boolean(drawing.is_active) : Boolean(refUrl),
    category_id: drawing ? drawing.category_id : null,
    category_name: cat ? cat.name : null,
    category_slug: cat ? cat.slug : null,
    is_liked: isLiked,
    is_inspiration: isInspiration,
    is_following_author: authorFollowStatus === 'accepted',
    author_follow_status: authorFollowStatus,
  };
}

async function create({
  userId,
  drawingId = null,
  referenceImageUrl = null,
  postImageUrl,
  timelapseVideoUrl = null,
  hasTimelapse = false,
  colorsUsed = [],
  toolsUsed = [],
  caption = null,
}) {
  const numUserId = Number(userId);
  const numDrawingId = drawingId ? parsePositiveInt(drawingId, 'drawing_id') : null;
  const cleanRefUrl = referenceImageUrl || null;
  const cleanTimelapseUrl = hasTimelapse && timelapseVideoUrl ? timelapseVideoUrl : null;
  const finalHasTimelapse = Boolean(hasTimelapse && cleanTimelapseUrl);
  const cleanColors = Array.isArray(colorsUsed) ? colorsUsed : [];
  const cleanTools = Array.isArray(toolsUsed) ? toolsUsed : [];

  if (db.getMode() === 'postgres') {
    const { rows } = await db.getPool().query(
      `INSERT INTO posts (user_id, drawing_id, reference_image_url, post_image_url, timelapse_video_url, has_timelapse, colors_used, tools_used, caption)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9)
       RETURNING id`,
      [
        numUserId,
        numDrawingId,
        cleanRefUrl,
        postImageUrl,
        cleanTimelapseUrl,
        finalHasTimelapse,
        JSON.stringify(cleanColors),
        JSON.stringify(cleanTools),
        caption,
      ]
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
    reference_image_url: cleanRefUrl,
    post_image_url: postImageUrl,
    timelapse_video_url: cleanTimelapseUrl,
    has_timelapse: finalHasTimelapse,
    colors_used: cleanColors,
    tools_used: cleanTools,
    caption,
    like_count: 0,
    comments_count: 0,
    plays_count: 0,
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
  tab = 'feed',
  search = '',
  sort = 'latest',
  limit = 30,
  offset = 0,
} = {}) {
  const safePagination = parsePagination({ limit, offset }, { defaultLimit: 30, maxLimit: 100 });
  const filterUserId = userId !== undefined && userId !== '' ? parsePositiveInt(userId, 'user_id') : null;
  const filterDrawingId = drawingId !== undefined && drawingId !== '' ? parsePositiveInt(drawingId, 'drawing_id') : null;
  const safeExcludeUserId = excludeUserId ? Number(excludeUserId) : null;
  const cleanSearch = typeof search === 'string' ? search.trim().toLowerCase() : '';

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
    if (tab === 'pops') {
      conditions.push('p.has_timelapse = true AND p.timelapse_video_url IS NOT NULL');
    }
    if (cleanSearch) {
      const qIdx = idx++;
      values.push(`%${cleanSearch}%`);
      conditions.push(
        `(LOWER(COALESCE(p.caption, '')) LIKE $${qIdx} OR LOWER(COALESCE(d.title, '')) LIKE $${qIdx} OR LOWER(u.name) LIKE $${qIdx} OR LOWER(COALESCE(u.username, '')) LIKE $${qIdx})`
      );
    }
    if (sort === 'following') {
      if (!currentUserId) return [];
      conditions.push(
        `EXISTS (SELECT 1 FROM user_follows uf WHERE uf.follower_id = $${currentUidIdx} AND uf.following_id = p.user_id AND uf.status = 'accepted')`
      );
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const orderBy =
      sort === 'tops'
        ? 'ORDER BY p.like_count DESC, p.created_at DESC'
        : sort === 'popular'
          ? 'ORDER BY (p.like_count + p.comments_count * 2 + p.plays_count) DESC, p.created_at DESC'
          : 'ORDER BY p.created_at DESC, p.id DESC';

    values.push(safePagination.limit);
    const limitIdx = idx++;
    values.push(safePagination.offset);
    const offsetIdx = idx++;

    const { rows } = await db.getPool().query(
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
                WHERE pl.post_id = p.id AND pl.user_id = $${currentUidIdx}
              ) AS is_liked,
              EXISTS (
                SELECT 1 FROM post_inspirations pi
                WHERE pi.post_id = p.id AND pi.user_id = $${currentUidIdx}
              ) AS is_inspiration,
              EXISTS (
                SELECT 1 FROM user_follows uf
                WHERE uf.follower_id = $${currentUidIdx} AND uf.following_id = p.user_id AND uf.status = 'accepted'
              ) AS is_following_author,
              COALESCE(
                (SELECT uf.status FROM user_follows uf
                 WHERE uf.follower_id = $${currentUidIdx} AND uf.following_id = p.user_id
                 LIMIT 1),
                'none'
              ) AS author_follow_status
       FROM posts p
       JOIN users u ON u.id = p.user_id
       LEFT JOIN drawings d ON d.id = p.drawing_id
       LEFT JOIN categories c ON c.id = d.category_id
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
  if (tab === 'pops') {
    items = items.filter((p) => Boolean(p.has_timelapse && p.timelapse_video_url));
  }
  if (cleanSearch) {
    items = items.filter((p) => {
      const u = (store.users || []).find((entry) => entry.id === p.user_id);
      const d = p.drawing_id ? (store.drawings || []).find((entry) => entry.id === p.drawing_id) : null;
      return (
        (p.caption && p.caption.toLowerCase().includes(cleanSearch)) ||
        (d && d.title && d.title.toLowerCase().includes(cleanSearch)) ||
        (u && u.name && u.name.toLowerCase().includes(cleanSearch)) ||
        (u && u.username && u.username.toLowerCase().includes(cleanSearch))
      );
    });
  }
  if (sort === 'following') {
    if (!currentUserId) return [];
    const uid = Number(currentUserId);
    const followedSet = new Set(
      (store.user_follows || [])
        .filter((f) => f.follower_id === uid && (f.status || 'accepted') === 'accepted')
        .map((f) => f.following_id)
    );
    items = items.filter((p) => followedSet.has(p.user_id));
  }
  items = items.slice().sort((a, b) => {
    if (sort === 'tops') {
      return b.like_count - a.like_count || b.id - a.id;
    }
    if (sort === 'popular') {
      const scoreA = (a.like_count || 0) + (a.comments_count || 0) * 2 + (a.plays_count || 0);
      const scoreB = (b.like_count || 0) + (b.comments_count || 0) * 2 + (b.plays_count || 0);
      return scoreB - scoreA || b.id - a.id;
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
                SELECT 1 FROM post_inspirations pi
                WHERE pi.post_id = p.id AND pi.user_id = $2
              ) AS is_inspiration,
              EXISTS (
                SELECT 1 FROM user_follows uf
                WHERE uf.follower_id = $2 AND uf.following_id = p.user_id AND uf.status = 'accepted'
              ) AS is_following_author,
              COALESCE(
                (SELECT uf.status FROM user_follows uf
                 WHERE uf.follower_id = $2 AND uf.following_id = p.user_id
                 LIMIT 1),
                'none'
              ) AS author_follow_status
       FROM posts p
       JOIN users u ON u.id = p.user_id
       LEFT JOIN drawings d ON d.id = p.drawing_id
       LEFT JOIN categories c ON c.id = d.category_id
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
    const client = await db.getPool().connect();
    try {
      await client.query('BEGIN');
      const { rowCount } = await client.query(
        'DELETE FROM posts WHERE id = $1 AND user_id = $2',
        [numId, numUserId]
      );
      if (rowCount > 0) {
        await client.query(
          "DELETE FROM comments WHERE target_type = 'post' AND target_id = $1",
          [numId]
        );
      }
      await client.query('COMMIT');
      return rowCount > 0;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  const store = db.getJsonStore();
  ensureJsonCollections(store);
  const idx = store.posts.findIndex((p) => p.id === numId && p.user_id === numUserId);
  if (idx === -1) return false;
  store.posts.splice(idx, 1);
  store.post_likes = store.post_likes.filter((l) => l.post_id !== numId);
  const removedCommentIds = new Set(
    store.comments
      .filter((c) => c.target_type === 'post' && c.target_id === numId)
      .map((c) => c.id)
  );
  store.comments = store.comments.filter((c) => !removedCommentIds.has(c.id));
  store.comment_likes = (store.comment_likes || []).filter((l) => !removedCommentIds.has(l.comment_id));
  store.post_inspirations = (store.post_inspirations || []).filter((pi) => pi.post_id !== numId);
  store.post_reports = (store.post_reports || []).filter((r) => r.post_id !== numId);
  store.notifications = (store.notifications || []).filter((n) => n.post_id !== numId);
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
      const postCheck = await client.query(
        'SELECT id, user_id, drawing_id FROM posts WHERE id = $1 FOR UPDATE',
        [numPostId]
      );
      if (postCheck.rowCount === 0) {
        await client.query('ROLLBACK');
        return null;
      }
      const postOwnerId = postCheck.rows[0].user_id;
      const postDrawingId = postCheck.rows[0].drawing_id;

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
      if (liked) {
        await notificationModel.createNotification({
          recipientId: postOwnerId,
          actorId: numUserId,
          type: 'post_like',
          postId: numPostId,
          drawingId: postDrawingId,
        });
      } else {
        await notificationModel.removeLikeNotification({
          recipientId: postOwnerId,
          actorId: numUserId,
          type: 'post_like',
          postId: numPostId,
        });
      }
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
  if (liked) {
    await notificationModel.createNotification({
      recipientId: post.user_id,
      actorId: numUserId,
      type: 'post_like',
      postId: numPostId,
      drawingId: post.drawing_id,
    });
  } else {
    await notificationModel.removeLikeNotification({
      recipientId: post.user_id,
      actorId: numUserId,
      type: 'post_like',
      postId: numPostId,
    });
  }
  return { post_id: numPostId, liked, like_count: post.like_count };
}

async function incrementPlays(postId) {
  const numPostId = parsePositiveInt(postId, 'post_id');
  if (db.getMode() === 'postgres') {
    const { rows } = await db.getPool().query(
      'UPDATE posts SET plays_count = plays_count + 1 WHERE id = $1 RETURNING id AS post_id, plays_count',
      [numPostId]
    );
    return rows[0] || null;
  }

  const store = db.getJsonStore();
  ensureJsonCollections(store);
  const post = store.posts.find((p) => p.id === numPostId);
  if (!post) return null;
  post.plays_count = (post.plays_count || 0) + 1;
  db.saveJsonStore();
  return { post_id: numPostId, plays_count: post.plays_count };
}

module.exports = {
  create,
  findAll,
  findById,
  removeOwned,
  toggleLike,
  incrementPlays,
  ensureJsonCollections,
  enrichJsonPost,
};
