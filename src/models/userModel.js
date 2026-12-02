const db = require('../config/db');

function sanitizeUser(user) {
  if (!user) return null;
  const { password_hash, ...safe } = user;
  return safe;
}

async function findByEmail(email) {
  const normalized = email.trim().toLowerCase();
  if (db.getMode() === 'postgres') {
    const { rows } = await db.getPool().query('SELECT * FROM users WHERE LOWER(email) = $1', [normalized]);
    return rows[0] || null;
  }
  const store = db.getJsonStore();
  return store.users.find((u) => u.email.toLowerCase() === normalized) || null;
}

async function findById(id) {
  const numId = Number(id);
  if (db.getMode() === 'postgres') {
    const { rows } = await db.getPool().query('SELECT * FROM users WHERE id = $1', [numId]);
    return rows[0] || null;
  }
  const store = db.getJsonStore();
  return store.users.find((u) => u.id === numId) || null;
}

async function findByGoogleId(googleId) {
  if (!googleId) return null;
  if (db.getMode() === 'postgres') {
    const { rows } = await db.getPool().query('SELECT * FROM users WHERE google_id = $1', [googleId]);
    return rows[0] || null;
  }
  return db.getJsonStore().users.find((u) => u.google_id === googleId) || null;
}

async function create({
  name,
  email,
  passwordHash = null,
  googleId = null,
  authProvider = 'local',
  avatarUrl = null,
  role = 'user',
}) {
  const normalized = email.trim().toLowerCase();
  if (db.getMode() === 'postgres') {
    const { rows } = await db.getPool().query(
      `INSERT INTO users (name, email, password_hash, google_id, auth_provider, avatar_url, role)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [name.trim(), normalized, passwordHash, googleId, authProvider, avatarUrl, role]
    );
    return rows[0];
  }
  const store = db.getJsonStore();
  const now = new Date().toISOString();
  store.counters.users += 1;
  const user = {
    id: store.counters.users,
    name: name.trim(),
    email: normalized,
    password_hash: passwordHash,
    google_id: googleId,
    auth_provider: authProvider,
    role,
    avatar_url: avatarUrl,
    is_pro: false,
    trial_ends_at: null,
    created_at: now,
    updated_at: now,
  };
  store.users.push(user);
  db.saveJsonStore();
  return user;
}

async function update(id, fields) {
  const numId = Number(id);
  if (db.getMode() === 'postgres') {
    const allowed = ['name', 'avatar_url', 'is_pro', 'trial_ends_at', 'google_id', 'auth_provider'];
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
      `UPDATE users SET ${sets.join(', ')} WHERE id = $${idx} RETURNING *`,
      values
    );
    return rows[0] || null;
  }

  const store = db.getJsonStore();
  const user = store.users.find((u) => u.id === numId);
  if (!user) return null;
  if (fields.name !== undefined) user.name = fields.name;
  if (fields.avatar_url !== undefined) user.avatar_url = fields.avatar_url;
  if (fields.is_pro !== undefined) user.is_pro = fields.is_pro;
  if (fields.trial_ends_at !== undefined) user.trial_ends_at = fields.trial_ends_at;
  if (fields.google_id !== undefined) user.google_id = fields.google_id;
  if (fields.auth_provider !== undefined) user.auth_provider = fields.auth_provider;
  user.updated_at = new Date().toISOString();
  db.saveJsonStore();
  return user;
}

async function countAll() {
  if (db.getMode() === 'postgres') {
    const { rows } = await db.getPool().query('SELECT COUNT(*)::int AS count FROM users');
    return rows[0].count;
  }
  return db.getJsonStore().users.length;
}

async function getProfileCounts(userId) {
  const numUserId = Number(userId);
  if (db.getMode() === 'postgres') {
    const { rows } = await db.getPool().query(
      `SELECT
         (SELECT COUNT(*)::int FROM posts WHERE user_id = $1) AS posts_count,
         (SELECT COUNT(*)::int FROM user_library WHERE user_id = $1) AS drawings_count,
         (SELECT COUNT(*)::int FROM favorites WHERE user_id = $1) AS favorites_count,
         (SELECT COALESCE(SUM(like_count), 0)::int FROM posts WHERE user_id = $1) AS likes_count`,
      [numUserId]
    );
    return rows[0];
  }

  const store = db.getJsonStore();
  const posts = (store.posts || []).filter((p) => p.user_id === numUserId);
  const drawingsCount = (store.user_library || []).filter((l) => l.user_id === numUserId).length;
  const favoritesCount = (store.favorites || []).filter((f) => f.user_id === numUserId).length;
  const likesCount = posts.reduce((sum, p) => sum + (p.like_count || 0), 0);

  return {
    posts_count: posts.length,
    drawings_count: drawingsCount,
    favorites_count: favoritesCount,
    likes_count: likesCount,
  };
}

module.exports = {
  sanitizeUser,
  findByEmail,
  findById,
  findByGoogleId,
  create,
  update,
  countAll,
  getProfileCounts,
};
