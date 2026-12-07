const db = require('../config/db');
const { parsePositiveInt } = require('../utils/params');

function formatJsonLibraryEntry(entry, store) {
  const d = entry.drawing_id ? store.drawings.find((item) => item.id === entry.drawing_id) : null;
  const c = d ? store.categories.find((cat) => cat.id === d.category_id) : null;
  const refUrl = d ? d.reference_image_url : entry.reference_image_url || null;
  const defaultTitle = refUrl ? 'Custom Reference' : 'Freehand Drawing';
  return {
    ...entry,
    title: d ? d.title : entry.title || defaultTitle,
    line_art_url: d ? d.line_art_url : null,
    reference_image_url: refUrl,
    thumbnail_url: d ? d.thumbnail_url : refUrl || entry.colored_image_url || null,
    is_pro: d ? d.is_pro : false,
    category_name: c ? c.name : null,
    is_custom_reference: !entry.drawing_id && Boolean(refUrl),
    is_freehand: !entry.drawing_id && !refUrl,
  };
}

async function findByUser(userId) {
  const numUserId = Number(userId);
  if (db.getMode() === 'postgres') {
    const { rows } = await db.getPool().query(
      `SELECT ul.*,
              COALESCE(
                d.title,
                ul.title,
                CASE WHEN ul.reference_image_url IS NOT NULL THEN 'Custom Reference' ELSE 'Freehand Drawing' END
              ) AS title,
              d.line_art_url,
              COALESCE(d.reference_image_url, ul.reference_image_url) AS reference_image_url,
              COALESCE(d.thumbnail_url, ul.reference_image_url, ul.colored_image_url) AS thumbnail_url,
              COALESCE(d.is_pro, false) AS is_pro,
              c.name AS category_name,
              (ul.drawing_id IS NULL AND ul.reference_image_url IS NOT NULL) AS is_custom_reference,
              (ul.drawing_id IS NULL AND ul.reference_image_url IS NULL) AS is_freehand
       FROM user_library ul
       LEFT JOIN drawings d ON d.id = ul.drawing_id
       LEFT JOIN categories c ON c.id = d.category_id
       WHERE ul.user_id = $1
       ORDER BY ul.updated_at DESC, ul.id DESC`,
      [numUserId]
    );
    return rows.map((r) => ({
      ...r,
      is_custom_reference: Boolean(r.is_custom_reference),
      is_freehand: Boolean(r.is_freehand),
    }));
  }

  const store = db.getJsonStore();
  return (store.user_library || [])
    .filter((entry) => entry.user_id === numUserId)
    .sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at) || b.id - a.id)
    .map((entry) => formatJsonLibraryEntry(entry, store));
}

async function findByIdOwned(id, userId) {
  const numId = parsePositiveInt(id, 'library_id');
  const numUserId = Number(userId);
  if (db.getMode() === 'postgres') {
    const { rows } = await db.getPool().query(
      `SELECT ul.*,
              COALESCE(
                d.title,
                ul.title,
                CASE WHEN ul.reference_image_url IS NOT NULL THEN 'Custom Reference' ELSE 'Freehand Drawing' END
              ) AS title,
              d.line_art_url,
              COALESCE(d.reference_image_url, ul.reference_image_url) AS reference_image_url,
              COALESCE(d.thumbnail_url, ul.reference_image_url, ul.colored_image_url) AS thumbnail_url,
              COALESCE(d.is_pro, false) AS is_pro,
              c.name AS category_name,
              (ul.drawing_id IS NULL AND ul.reference_image_url IS NOT NULL) AS is_custom_reference,
              (ul.drawing_id IS NULL AND ul.reference_image_url IS NULL) AS is_freehand
       FROM user_library ul
       LEFT JOIN drawings d ON d.id = ul.drawing_id
       LEFT JOIN categories c ON c.id = d.category_id
       WHERE ul.id = $1 AND ul.user_id = $2`,
      [numId, numUserId]
    );
    return rows[0]
      ? {
          ...rows[0],
          is_custom_reference: Boolean(rows[0].is_custom_reference),
          is_freehand: Boolean(rows[0].is_freehand),
        }
      : null;
  }

  const store = db.getJsonStore();
  const entry = (store.user_library || []).find((e) => e.id === numId && e.user_id === numUserId);
  return entry ? formatJsonLibraryEntry(entry, store) : null;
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
      title: null,
      reference_image_url: null,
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

async function saveCustomReference({
  userId,
  libraryId = null,
  title = 'Custom Reference',
  referenceImageUrl = null,
  coloredImageUrl = null,
  fillData = {},
  isCompleted = false,
}) {
  const numUserId = Number(userId);
  const numLibraryId = libraryId ? parsePositiveInt(libraryId, 'library_id') : null;
  const cleanTitle = title ? String(title).trim().slice(0, 255) : 'Custom Reference';

  if (db.getMode() === 'postgres') {
    if (numLibraryId) {
      const { rows } = await db.getPool().query(
        `UPDATE user_library
         SET title = COALESCE($3, title),
             reference_image_url = COALESCE($4, reference_image_url),
             colored_image_url = COALESCE($5, colored_image_url),
             fill_data = $6::jsonb,
             is_completed = $7,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $1 AND user_id = $2 AND drawing_id IS NULL
         RETURNING *`,
        [
          numLibraryId,
          numUserId,
          title ? cleanTitle : null,
          referenceImageUrl || null,
          coloredImageUrl || null,
          JSON.stringify(fillData),
          Boolean(isCompleted),
        ]
      );
      if (rows.length === 0) return null;
      return findByIdOwned(rows[0].id, numUserId);
    }

    const { rows } = await db.getPool().query(
      `INSERT INTO user_library (user_id, drawing_id, title, reference_image_url, colored_image_url, fill_data, is_completed)
       VALUES ($1, NULL, $2, $3, $4, $5::jsonb, $6)
       RETURNING id`,
      [numUserId, cleanTitle, referenceImageUrl, coloredImageUrl || null, JSON.stringify(fillData), Boolean(isCompleted)]
    );
    return findByIdOwned(rows[0].id, numUserId);
  }

  const store = db.getJsonStore();
  store.user_library = store.user_library || [];
  const now = new Date().toISOString();

  if (numLibraryId) {
    const entry = store.user_library.find(
      (e) => e.id === numLibraryId && e.user_id === numUserId && !e.drawing_id
    );
    if (!entry) return null;
    if (title) entry.title = cleanTitle;
    if (referenceImageUrl) entry.reference_image_url = referenceImageUrl;
    if (coloredImageUrl) entry.colored_image_url = coloredImageUrl;
    entry.fill_data = fillData;
    entry.is_completed = Boolean(isCompleted);
    entry.updated_at = now;
    db.saveJsonStore();
    return formatJsonLibraryEntry(entry, store);
  }

  store.counters.user_library = (store.counters.user_library || 0) + 1;
  const entry = {
    id: store.counters.user_library,
    user_id: numUserId,
    drawing_id: null,
    title: cleanTitle,
    reference_image_url: referenceImageUrl,
    colored_image_url: coloredImageUrl || null,
    fill_data: fillData,
    is_completed: Boolean(isCompleted),
    created_at: now,
    updated_at: now,
  };
  store.user_library.push(entry);
  db.saveJsonStore();
  return formatJsonLibraryEntry(entry, store);
}

async function remove(id, userId) {
  const numId = parsePositiveInt(id, 'library_id');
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

module.exports = { findByUser, findByIdOwned, upsert, saveCustomReference, remove };
