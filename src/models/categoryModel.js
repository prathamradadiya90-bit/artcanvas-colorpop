const db = require('../config/db');
const { HttpError, parsePositiveInt } = require('../utils/params');
const catalogMetaModel = require('./catalogMetaModel');

function toSlug(name) {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

async function findAll({ includeInactive = false } = {}) {
  if (db.getMode() === 'postgres') {
    const where = includeInactive ? '' : 'WHERE is_active = true';
    const { rows } = await db.getPool().query(
      `SELECT * FROM categories ${where} ORDER BY display_order ASC, id ASC`
    );
    return rows;
  }
  const store = db.getJsonStore();
  return store.categories
    .filter((c) => includeInactive || c.is_active)
    .sort((a, b) => a.display_order - b.display_order || a.id - b.id);
}

async function findById(id) {
  const numId = parsePositiveInt(id, 'category_id');
  if (db.getMode() === 'postgres') {
    const { rows } = await db.getPool().query('SELECT * FROM categories WHERE id = $1', [numId]);
    return rows[0] || null;
  }
  return db.getJsonStore().categories.find((c) => c.id === numId) || null;
}

function parseBoolean(val) {
  return val === true || val === 'true';
}

function normalizeNameAndSlug(name) {
  if (typeof name !== 'string' || !name.trim()) {
    throw new HttpError(422, 'Category name must be a non-empty string');
  }
  const trimmed = name.trim();
  const slug = toSlug(trimmed);
  if (!slug) {
    throw new HttpError(422, 'Category name must contain at least one letter or number');
  }
  return { name: trimmed, slug };
}

async function create({ name, display_order = 0, is_active = true }) {
  const { name: trimmedName, slug } = normalizeNameAndSlug(name);
  const active = parseBoolean(is_active);
  if (db.getMode() === 'postgres') {
    const existing = await db
      .getPool()
      .query('SELECT id FROM categories WHERE slug = $1 OR LOWER(name) = LOWER($2)', [slug, trimmedName]);
    if (existing.rowCount > 0) {
      throw new HttpError(409, 'Category with this name or slug already exists');
    }
    const { rows } = await db.getPool().query(
      `INSERT INTO categories (name, slug, display_order, is_active)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [trimmedName, slug, Number(display_order), active]
    );
    await catalogMetaModel.touchTimestamp();
    return rows[0];
  }
  const store = db.getJsonStore();
  if (store.categories.some((c) => c.slug === slug || c.name.toLowerCase() === trimmedName.toLowerCase())) {
    throw new HttpError(409, 'Category with this name or slug already exists');
  }
  store.counters.categories += 1;
  const cat = {
    id: store.counters.categories,
    name: trimmedName,
    slug,
    display_order: Number(display_order),
    is_active: active,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
  store.categories.push(cat);
  db.saveJsonStore();
  await catalogMetaModel.touchTimestamp();
  return cat;
}

async function update(id, fields) {
  const numId = parsePositiveInt(id, 'category_id');
  const normalized = fields.name !== undefined ? normalizeNameAndSlug(fields.name) : null;

  if (db.getMode() === 'postgres') {
    const sets = [];
    const values = [];
    let idx = 1;
    if (normalized) {
      const conflict = await db
        .getPool()
        .query(
          'SELECT id FROM categories WHERE (slug = $1 OR LOWER(name) = LOWER($2)) AND id <> $3',
          [normalized.slug, normalized.name, numId]
        );
      if (conflict.rowCount > 0) {
        throw new HttpError(409, 'Category with this name or slug already exists');
      }
      sets.push(`name = $${idx++}`);
      values.push(normalized.name);
      sets.push(`slug = $${idx++}`);
      values.push(normalized.slug);
    }
    if (fields.display_order !== undefined) {
      sets.push(`display_order = $${idx++}`);
      values.push(Number(fields.display_order));
    }
    if (fields.is_active !== undefined) {
      sets.push(`is_active = $${idx++}`);
      values.push(parseBoolean(fields.is_active));
    }
    if (sets.length === 0) return findById(numId);
    sets.push(`updated_at = CURRENT_TIMESTAMP`);
    values.push(numId);
    const { rows } = await db.getPool().query(
      `UPDATE categories SET ${sets.join(', ')} WHERE id = $${idx} RETURNING *`,
      values
    );
    if (rows[0]) await catalogMetaModel.touchTimestamp();
    return rows[0] || null;
  }

  const store = db.getJsonStore();
  const cat = store.categories.find((c) => c.id === numId);
  if (!cat) return null;
  if (normalized) {
    if (
      store.categories.some(
        (c) =>
          c.id !== numId &&
          (c.slug === normalized.slug || c.name.toLowerCase() === normalized.name.toLowerCase())
      )
    ) {
      throw new HttpError(409, 'Category with this name or slug already exists');
    }
    cat.name = normalized.name;
    cat.slug = normalized.slug;
  }
  if (fields.display_order !== undefined) cat.display_order = Number(fields.display_order);
  if (fields.is_active !== undefined) cat.is_active = parseBoolean(fields.is_active);
  cat.updated_at = new Date().toISOString();
  db.saveJsonStore();
  await catalogMetaModel.touchTimestamp();
  return cat;
}

async function remove(id) {
  const numId = parsePositiveInt(id, 'category_id');
  if (db.getMode() === 'postgres') {
    const { rowCount } = await db.getPool().query('DELETE FROM categories WHERE id = $1', [numId]);
    if (rowCount > 0) await catalogMetaModel.touchTimestamp();
    return rowCount > 0;
  }
  const store = db.getJsonStore();
  const idx = store.categories.findIndex((c) => c.id === numId);
  if (idx === -1) return false;
  store.categories.splice(idx, 1);
  store.drawings = store.drawings.filter((d) => d.category_id !== numId);
  db.saveJsonStore();
  await catalogMetaModel.touchTimestamp();
  return true;
}

module.exports = { findAll, findById, create, update, remove };
