const db = require('../config/db');
const { parsePositiveInt, parsePagination } = require('../utils/params');
const catalogMetaModel = require('./catalogMetaModel');

function enrichDrawing(drawing, categories) {
  const cat = categories.find((c) => c.id === drawing.category_id);
  return {
    ...drawing,
    category_name: cat ? cat.name : null,
    category_slug: cat ? cat.slug : null,
  };
}

async function findAll({ categoryId, search, isPro, sort = 'latest', limit = 50, offset = 0, includeInactive = false } = {}) {
  const safePagination = parsePagination({ limit, offset }, { defaultLimit: 50, maxLimit: 200 });
  const safeCategoryId = categoryId !== undefined && categoryId !== '' ? parsePositiveInt(categoryId, 'category_id') : null;

  if (db.getMode() === 'postgres') {
    const conditions = [];
    const values = [];
    let idx = 1;

    if (!includeInactive) {
      conditions.push('d.is_active = true');
    }
    if (safeCategoryId) {
      conditions.push(`d.category_id = $${idx++}`);
      values.push(safeCategoryId);
    }
    if (search) {
      conditions.push(`LOWER(d.title) LIKE $${idx++}`);
      values.push(`%${search.trim().toLowerCase()}%`);
    }
    if (isPro !== undefined) {
      conditions.push(`d.is_pro = $${idx++}`);
      values.push(Boolean(isPro));
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const orderBy =
      sort === 'trending'
        ? 'ORDER BY d.likes_count DESC, d.views_count DESC'
        : 'ORDER BY d.created_at DESC, d.id DESC';

    values.push(safePagination.limit);
    const limitIdx = idx++;
    values.push(safePagination.offset);
    const offsetIdx = idx++;

    const { rows } = await db.getPool().query(
      `SELECT d.*, c.name AS category_name, c.slug AS category_slug
       FROM drawings d
       JOIN categories c ON c.id = d.category_id
       ${where}
       ${orderBy}
       LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
      values
    );
    return rows;
  }

  const store = db.getJsonStore();
  let items = store.drawings.filter((d) => includeInactive || d.is_active);
  if (safeCategoryId) {
    items = items.filter((d) => d.category_id === safeCategoryId);
  }
  if (search) {
    const q = search.trim().toLowerCase();
    items = items.filter((d) => d.title.toLowerCase().includes(q));
  }
  if (isPro !== undefined) {
    items = items.filter((d) => d.is_pro === Boolean(isPro));
  }

  items = items.slice().sort((a, b) => {
    if (sort === 'trending') {
      return b.likes_count - a.likes_count || b.views_count - a.views_count;
    }
    return b.id - a.id;
  });

  return items
    .slice(safePagination.offset, safePagination.offset + safePagination.limit)
    .map((d) => enrichDrawing(d, store.categories));
}

async function findById(id) {
  const numId = parsePositiveInt(id, 'drawing_id');
  if (db.getMode() === 'postgres') {
    const { rows } = await db.getPool().query(
      `SELECT d.*, c.name AS category_name, c.slug AS category_slug
       FROM drawings d
       JOIN categories c ON c.id = d.category_id
       WHERE d.id = $1`,
      [numId]
    );
    return rows[0] || null;
  }
  const store = db.getJsonStore();
  const drawing = store.drawings.find((d) => d.id === numId);
  return drawing ? enrichDrawing(drawing, store.categories) : null;
}

async function incrementViews(id) {
  const numId = Number(id);
  if (db.getMode() === 'postgres') {
    await db.getPool().query('UPDATE drawings SET views_count = views_count + 1 WHERE id = $1', [numId]);
    return;
  }
  const store = db.getJsonStore();
  const drawing = store.drawings.find((d) => d.id === numId);
  if (drawing) {
    drawing.views_count += 1;
    db.saveJsonStore();
  }
}

async function create({ title, category_id, line_art_url, reference_image_url, thumbnail_url, is_pro = false }) {
  if (db.getMode() === 'postgres') {
    const { rows } = await db.getPool().query(
      `INSERT INTO drawings (title, category_id, line_art_url, reference_image_url, thumbnail_url, is_pro)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [title.trim(), Number(category_id), line_art_url, reference_image_url, thumbnail_url || reference_image_url, Boolean(is_pro)]
    );
    await catalogMetaModel.touchTimestamp();
    return findById(rows[0].id);
  }

  const store = db.getJsonStore();
  store.counters.drawings += 1;
  const drawing = {
    id: store.counters.drawings,
    title: title.trim(),
    category_id: Number(category_id),
    line_art_url,
    reference_image_url,
    thumbnail_url: thumbnail_url || reference_image_url,
    is_pro: Boolean(is_pro),
    likes_count: 0,
    views_count: 0,
    is_active: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
  store.drawings.push(drawing);
  db.saveJsonStore();
  await catalogMetaModel.touchTimestamp();
  return enrichDrawing(drawing, store.categories);
}

async function update(id, fields) {
  const numId = parsePositiveInt(id, 'drawing_id');
  if (db.getMode() === 'postgres') {
    const allowed = ['title', 'category_id', 'line_art_url', 'reference_image_url', 'thumbnail_url', 'is_pro', 'is_active'];
    const sets = [];
    const values = [];
    let idx = 1;
    for (const key of allowed) {
      if (fields[key] !== undefined) {
        sets.push(`${key} = $${idx++}`);
        values.push(fields[key]);
      }
    }
    if (sets.length === 0) return findById(numId);
    sets.push(`updated_at = CURRENT_TIMESTAMP`);
    values.push(numId);
    const { rows } = await db.getPool().query(
      `UPDATE drawings SET ${sets.join(', ')} WHERE id = $${idx} RETURNING id`,
      values
    );
    if (rows[0]) await catalogMetaModel.touchTimestamp();
    return rows[0] ? findById(rows[0].id) : null;
  }

  const store = db.getJsonStore();
  const drawing = store.drawings.find((d) => d.id === numId);
  if (!drawing) return null;
  if (fields.title !== undefined) drawing.title = fields.title.trim();
  if (fields.category_id !== undefined) drawing.category_id = Number(fields.category_id);
  if (fields.line_art_url !== undefined) drawing.line_art_url = fields.line_art_url;
  if (fields.reference_image_url !== undefined) drawing.reference_image_url = fields.reference_image_url;
  if (fields.thumbnail_url !== undefined) drawing.thumbnail_url = fields.thumbnail_url;
  if (fields.is_pro !== undefined) drawing.is_pro = Boolean(fields.is_pro);
  if (fields.is_active !== undefined) drawing.is_active = Boolean(fields.is_active);
  drawing.updated_at = new Date().toISOString();
  db.saveJsonStore();
  await catalogMetaModel.touchTimestamp();
  return enrichDrawing(drawing, store.categories);
}

async function remove(id) {
  const numId = parsePositiveInt(id, 'drawing_id');
  if (db.getMode() === 'postgres') {
    const { rowCount } = await db.getPool().query('DELETE FROM drawings WHERE id = $1', [numId]);
    if (rowCount > 0) await catalogMetaModel.touchTimestamp();
    return rowCount > 0;
  }
  const store = db.getJsonStore();
  const idx = store.drawings.findIndex((d) => d.id === numId);
  if (idx === -1) return false;
  store.drawings.splice(idx, 1);
  db.saveJsonStore();
  await catalogMetaModel.touchTimestamp();
  return true;
}

async function findSuggestions({ excludeDrawingId = null, categoryId = null, limit = 10, offset = 0 } = {}) {
  const safePagination = parsePagination({ limit, offset }, { defaultLimit: 10, maxLimit: 50 });
  const safeExcludeId =
    excludeDrawingId !== undefined && excludeDrawingId !== null && excludeDrawingId !== ''
      ? parsePositiveInt(excludeDrawingId, 'drawing_id')
      : null;
  const safeCategoryId =
    categoryId !== undefined && categoryId !== null && categoryId !== ''
      ? parsePositiveInt(categoryId, 'category_id')
      : null;

  if (db.getMode() === 'postgres') {
    const conditions = ['d.is_active = true'];
    const values = [];
    let idx = 1;

    if (safeExcludeId) {
      conditions.push(`d.id <> $${idx++}`);
      values.push(safeExcludeId);
    }

    let orderBy = 'ORDER BY d.likes_count DESC, d.views_count DESC, d.id DESC';
    if (safeCategoryId) {
      values.push(safeCategoryId);
      const catIdx = idx++;
      orderBy = `ORDER BY (d.category_id = $${catIdx}) DESC, d.likes_count DESC, d.views_count DESC, d.id DESC`;
    }

    values.push(safePagination.limit);
    const limitIdx = idx++;
    values.push(safePagination.offset);
    const offsetIdx = idx++;

    const { rows } = await db.getPool().query(
      `SELECT d.*, c.name AS category_name, c.slug AS category_slug
       FROM drawings d
       JOIN categories c ON c.id = d.category_id
       WHERE ${conditions.join(' AND ')}
       ${orderBy}
       LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
      values
    );
    return rows;
  }

  const store = db.getJsonStore();
  let items = store.drawings.filter((d) => d.is_active);
  if (safeExcludeId) {
    items = items.filter((d) => d.id !== safeExcludeId);
  }

  items = items.slice().sort((a, b) => {
    if (safeCategoryId) {
      const aMatch = a.category_id === safeCategoryId ? 1 : 0;
      const bMatch = b.category_id === safeCategoryId ? 1 : 0;
      if (bMatch !== aMatch) return bMatch - aMatch;
    }
    return b.likes_count - a.likes_count || b.views_count - a.views_count || b.id - a.id;
  });

  return items
    .slice(safePagination.offset, safePagination.offset + safePagination.limit)
    .map((d) => enrichDrawing(d, store.categories));
}

async function countAll() {
  if (db.getMode() === 'postgres') {
    const { rows } = await db.getPool().query('SELECT COUNT(*)::int AS count FROM drawings');
    return rows[0].count;
  }
  return db.getJsonStore().drawings.length;
}

module.exports = { findAll, findSuggestions, findById, incrementViews, create, update, remove, countAll };
