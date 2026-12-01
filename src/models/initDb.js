const fs = require('fs');
const path = require('path');
const db = require('../config/db');
const logger = require('../utils/logger');
const { createSeedState } = require('./seedData');

async function initDb() {
  const mode = await db.initConnection();

  if (mode === 'json') {
    db.resetJsonStore();
    logger.info('JSON store initialized and seeded at data/db.json');
    return;
  }

  const pool = db.getPool();
  const schemaPath = path.join(__dirname, 'schema.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf8');
  await pool.query(schemaSql);

  const seed = createSeedState();

  for (const user of seed.users) {
    await pool.query(
      `INSERT INTO users (name, email, password_hash, role, is_pro)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (email) DO NOTHING`,
      [user.name, user.email, user.password_hash, user.role, user.is_pro]
    );
  }

  // Backfill slug for any pre-existing categories
  const { rows: existingCats } = await pool.query('SELECT id, name, slug FROM categories');
  for (const row of existingCats) {
    if (!row.slug) {
      const slug = row.name.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
      await pool.query('UPDATE categories SET slug = $1 WHERE id = $2', [slug, row.id]);
    }
  }

  for (const cat of seed.categories) {
    const exists = existingCats.some(
      (c) => c.slug === cat.slug || c.name.toLowerCase() === cat.name.toLowerCase()
    );
    if (!exists) {
      await pool.query(
        `INSERT INTO categories (name, slug, display_order, is_active)
         VALUES ($1, $2, $3, $4)`,
        [cat.name, cat.slug, cat.display_order, cat.is_active]
      );
    }
  }

  const { rows: existingDrawings } = await pool.query('SELECT COUNT(*)::int AS count FROM drawings');
  if (existingDrawings[0].count === 0) {
    const { rows: cats } = await pool.query('SELECT id, slug FROM categories');
    const slugToId = Object.fromEntries(cats.map((c) => [c.slug, c.id]));

    const origIdToSlug = { 1: 'classical', 2: 'zen', 3: 'animals' };
    for (const d of seed.drawings) {
      const catId = slugToId[origIdToSlug[d.category_id]] || cats[0].id;
      await pool.query(
        `INSERT INTO drawings (title, category_id, line_art_url, reference_image_url, thumbnail_url, is_pro, likes_count, views_count)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [d.title, catId, d.line_art_url, d.reference_image_url, d.thumbnail_url, d.is_pro, d.likes_count, d.views_count]
      );
    }
  }

  logger.info('PostgreSQL schema and seed data initialized successfully.');
  await pool.end();
}

if (require.main === module) {
  initDb()
    .then(() => process.exit(0))
    .catch((err) => {
      logger.error(err);
      process.exit(1);
    });
}

module.exports = initDb;
