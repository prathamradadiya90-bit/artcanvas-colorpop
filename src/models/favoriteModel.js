const db = require('../config/db');
const { parsePositiveInt } = require('../utils/params');

function ensureJsonFavorites(store) {
  store.favorites = store.favorites || [];
  store.counters.favorites = store.counters.favorites || 0;
}

async function findByUser(userId) {
  const numUserId = Number(userId);
  if (db.getMode() === 'postgres') {
    const { rows } = await db.getPool().query(
      `SELECT f.id AS favorite_id,
              f.created_at AS favorited_at,
              d.*,
              c.name AS category_name,
              c.slug AS category_slug
       FROM favorites f
       JOIN drawings d ON d.id = f.drawing_id
       JOIN categories c ON c.id = d.category_id
       WHERE f.user_id = $1 AND d.is_active = true
       ORDER BY f.created_at DESC`,
      [numUserId]
    );
    return rows;
  }

  const store = db.getJsonStore();
  ensureJsonFavorites(store);
  return store.favorites
    .filter((f) => f.user_id === numUserId)
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .map((f) => {
      const d = store.drawings.find((item) => item.id === f.drawing_id && item.is_active);
      if (!d) return null;
      const c = store.categories.find((cat) => cat.id === d.category_id);
      return {
        favorite_id: f.id,
        favorited_at: f.created_at,
        ...d,
        category_name: c ? c.name : null,
        category_slug: c ? c.slug : null,
      };
    })
    .filter(Boolean);
}

async function add(userId, drawingId) {
  const numUserId = Number(userId);
  const numDrawingId = parsePositiveInt(drawingId, 'drawing_id');

  if (db.getMode() === 'postgres') {
    await db.getPool().query(
      `INSERT INTO favorites (user_id, drawing_id)
       VALUES ($1, $2)
       ON CONFLICT (user_id, drawing_id) DO NOTHING`,
      [numUserId, numDrawingId]
    );
    return { drawing_id: numDrawingId, is_favorite: true };
  }

  const store = db.getJsonStore();
  ensureJsonFavorites(store);
  const exists = store.favorites.some(
    (f) => f.user_id === numUserId && f.drawing_id === numDrawingId
  );
  if (!exists) {
    store.counters.favorites += 1;
    store.favorites.push({
      id: store.counters.favorites,
      user_id: numUserId,
      drawing_id: numDrawingId,
      created_at: new Date().toISOString(),
    });
    db.saveJsonStore();
  }
  return { drawing_id: numDrawingId, is_favorite: true };
}

async function toggle(userId, drawingId) {
  const numUserId = Number(userId);
  const numDrawingId = parsePositiveInt(drawingId, 'drawing_id');

  if (db.getMode() === 'postgres') {
    const deleted = await db.getPool().query(
      'DELETE FROM favorites WHERE user_id = $1 AND drawing_id = $2',
      [numUserId, numDrawingId]
    );
    if (deleted.rowCount > 0) {
      return { drawing_id: numDrawingId, is_favorite: false };
    }
    await db.getPool().query(
      'INSERT INTO favorites (user_id, drawing_id) VALUES ($1, $2)',
      [numUserId, numDrawingId]
    );
    return { drawing_id: numDrawingId, is_favorite: true };
  }

  const store = db.getJsonStore();
  ensureJsonFavorites(store);
  const idx = store.favorites.findIndex(
    (f) => f.user_id === numUserId && f.drawing_id === numDrawingId
  );
  if (idx !== -1) {
    store.favorites.splice(idx, 1);
    db.saveJsonStore();
    return { drawing_id: numDrawingId, is_favorite: false };
  }
  store.counters.favorites += 1;
  store.favorites.push({
    id: store.counters.favorites,
    user_id: numUserId,
    drawing_id: numDrawingId,
    created_at: new Date().toISOString(),
  });
  db.saveJsonStore();
  return { drawing_id: numDrawingId, is_favorite: true };
}

async function getFavoriteSet(userId) {
  if (!userId) return new Set();
  const numUserId = Number(userId);
  if (db.getMode() === 'postgres') {
    const { rows } = await db.getPool().query(
      'SELECT drawing_id FROM favorites WHERE user_id = $1',
      [numUserId]
    );
    return new Set(rows.map((r) => r.drawing_id));
  }

  const store = db.getJsonStore();
  ensureJsonFavorites(store);
  return new Set(
    store.favorites.filter((f) => f.user_id === numUserId).map((f) => f.drawing_id)
  );
}

module.exports = { findByUser, getFavoriteSet, add, toggle };
