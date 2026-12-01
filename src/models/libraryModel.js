const db = require('../config/db');

async function findByUser(userId) {
  const numUserId = Number(userId);
  if (db.getMode() === 'postgres') {
    const { rows } = await db.getPool().query(
      `SELECT ul.*, d.title, d.line_art_url, d.reference_image_url, d.thumbnail_url, d.is_pro, c.name AS category_name
       FROM user_library ul
       JOIN drawings d ON d.id = ul.drawing_id
       JOIN categories c ON c.id = d.category_id
       WHERE ul.user_id = $1
       ORDER BY ul.updated_at DESC`,
      [numUserId]
    );
    return rows;
  }

  const store = db.getJsonStore();
  return store.user_library
    .filter((entry) => entry.user_id === numUserId)
    .sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at))
    .map((entry) => {
      const d = store.drawings.find((item) => item.id === entry.drawing_id);
      const c = d ? store.categories.find((cat) => cat.id === d.category_id) : null;
      return {
        ...entry,
        title: d ? d.title : null,
        line_art_url: d ? d.line_art_url : null,
        reference_image_url: d ? d.reference_image_url : null,
        thumbnail_url: d ? d.thumbnail_url : null,
        is_pro: d ? d.is_pro : false,
        category_name: c ? c.name : null,
      };
    });
}

async function findOne(id, userId) {
  const numId = Number(id);
  const numUserId = Number(userId);
  if (db.getMode() === 'postgres') {
    const { rows } = await db.getPool().query(
      'SELECT * FROM user_library WHERE id = $1 AND user_id = $2',
      [numId, numUserId]
    );
    return rows[0] || null;
  }
  return (
    db.getJsonStore().user_library.find((e) => e.id === numId && e.user_id === numUserId) || null
  );
}

async function upsert({ userId, drawingId, coloredImageUrl, fillData = {}, isCompleted = false }) {
  const numUserId = Number(userId);
  const numDrawingId = Number(drawingId);

  if (db.getMode() === 'postgres') {
    const { rows } = await db.getPool().query(
      `INSERT INTO user_library (user_id, drawing_id, colored_image_url, fill_data, is_completed)
       VALUES ($1, $2, $3, $4::jsonb, $5)
       ON CONFLICT (user_id, drawing_id)
       DO UPDATE SET
         colored_image_url = COALESCE(EXCLUDED.colored_image_url, user_library.colored_image_url),
         fill_data = EXCLUDED.fill_data,
         is_completed = EXCLUDED.is_completed,
         updated_at = CURRENT_TIMESTAMP
       RETURNING *`,
      [numUserId, numDrawingId, coloredImageUrl || null, JSON.stringify(fillData), Boolean(isCompleted)]
    );
    return rows[0];
  }

  const store = db.getJsonStore();
  const now = new Date().toISOString();
  let entry = store.user_library.find(
    (e) => e.user_id === numUserId && e.drawing_id === numDrawingId
  );

  if (entry) {
    if (coloredImageUrl) entry.colored_image_url = coloredImageUrl;
    entry.fill_data = fillData;
    entry.is_completed = Boolean(isCompleted);
    entry.updated_at = now;
  } else {
    store.counters.user_library += 1;
    entry = {
      id: store.counters.user_library,
      user_id: numUserId,
      drawing_id: numDrawingId,
      colored_image_url: coloredImageUrl || null,
      fill_data: fillData,
      is_completed: Boolean(isCompleted),
      created_at: now,
      updated_at: now,
    };
    store.user_library.push(entry);
  }
  db.saveJsonStore();
  return entry;
}

async function remove(id, userId) {
  const numId = Number(id);
  const numUserId = Number(userId);
  if (db.getMode() === 'postgres') {
    const { rowCount } = await db.getPool().query(
      'DELETE FROM user_library WHERE id = $1 AND user_id = $2',
      [numId, numUserId]
    );
    return rowCount > 0;
  }
  const store = db.getJsonStore();
  const idx = store.user_library.findIndex((e) => e.id === numId && e.user_id === numUserId);
  if (idx === -1) return false;
  store.user_library.splice(idx, 1);
  db.saveJsonStore();
  return true;
}

module.exports = { findByUser, findOne, upsert, remove };
