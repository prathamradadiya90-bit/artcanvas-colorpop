const db = require('../config/db');
const { validateUsername, toBaseUsername } = require('../utils/username');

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

async function findByUsername(username) {
  const { valid, username: normalized } = validateUsername(username);
  if (!valid) return null;
  if (db.getMode() === 'postgres') {
    const { rows } = await db.getPool().query(
      'SELECT * FROM users WHERE LOWER(username) = $1',
      [normalized]
    );
    return rows[0] || null;
  }
  return (
    db.getJsonStore().users.find(
      (u) => u.username && u.username.toLowerCase() === normalized
    ) || null
  );
}

async function isUsernameAvailable(username, excludeUserId = null) {
  const check = validateUsername(username);
  if (!check.valid) {
    return { available: false, ...check };
  }
  const existing = await findByUsername(check.username);
  const takenByOther = Boolean(
    existing && (!excludeUserId || existing.id !== Number(excludeUserId))
  );
  return {
    valid: true,
    username: check.username,
    available: !takenByOther,
    reason: takenByOther ? 'Username is already taken' : null,
  };
}

async function generateUniqueUsername(seedText) {
  const base = toBaseUsername(seedText);
  let candidate = base;
  let suffix = 1;
  while (await findByUsername(candidate)) {
    const tag = `_${suffix}`;
    candidate = `${base.slice(0, 30 - tag.length)}${tag}`;
    suffix += 1;
  }
  return candidate;
}

async function create({
  name,
  username = null,
  email,
  passwordHash = null,
  googleId = null,
  authProvider = 'local',
  avatarUrl = null,
  bio = null,
  role = 'user',
}) {
  const normalized = email.trim().toLowerCase();
  let finalUsername;
  if (username) {
    const avail = await isUsernameAvailable(username);
    if (!avail.valid) {
      const err = new Error(avail.reason);
      err.statusCode = 400;
      throw err;
    }
    if (!avail.available) {
      const err = new Error('Username is already taken');
      err.statusCode = 409;
      throw err;
    }
    finalUsername = avail.username;
  } else {
    finalUsername = await generateUniqueUsername(normalized.split('@')[0] || name);
  }

  if (db.getMode() === 'postgres') {
    const { rows } = await db.getPool().query(
      `INSERT INTO users (name, username, email, password_hash, google_id, auth_provider, avatar_url, bio, role)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [name.trim(), finalUsername, normalized, passwordHash, googleId, authProvider, avatarUrl, bio, role]
    );
    return rows[0];
  }
  const store = db.getJsonStore();
  const now = new Date().toISOString();
  store.counters.users += 1;
  const user = {
    id: store.counters.users,
    name: name.trim(),
    username: finalUsername,
    email: normalized,
    password_hash: passwordHash,
    google_id: googleId,
    auth_provider: authProvider,
    role,
    avatar_url: avatarUrl,
    bio,
    is_private: false,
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
  const nextFields = { ...fields };
  if (nextFields.username !== undefined) {
    const avail = await isUsernameAvailable(nextFields.username, numId);
    if (!avail.valid) {
      const err = new Error(avail.reason);
      err.statusCode = 400;
      throw err;
    }
    if (!avail.available) {
      const err = new Error('Username is already taken');
      err.statusCode = 409;
      throw err;
    }
    nextFields.username = avail.username;
  }

  if (db.getMode() === 'postgres') {
    const allowed = ['name', 'username', 'avatar_url', 'bio', 'is_private', 'is_pro', 'trial_ends_at', 'google_id', 'auth_provider'];
    const sets = [];
    const values = [];
    let idx = 1;
    for (const key of allowed) {
      if (nextFields[key] !== undefined) {
        sets.push(`${key} = $${idx++}`);
        values.push(nextFields[key]);
      }
    }
    if (sets.length === 0) return findById(numId);
    sets.push(`updated_at = CURRENT_TIMESTAMP`);
    values.push(numId);
    try {
      const { rows } = await db.getPool().query(
        `UPDATE users SET ${sets.join(', ')} WHERE id = $${idx} RETURNING *`,
        values
      );
      return rows[0] || null;
    } catch (err) {
      if (err && err.code === '23505') {
        const conflict = new Error('Username is already taken');
        conflict.statusCode = 409;
        throw conflict;
      }
      throw err;
    }
  }

  const store = db.getJsonStore();
  const user = store.users.find((u) => u.id === numId);
  if (!user) return null;
  if (nextFields.name !== undefined) user.name = nextFields.name;
  if (nextFields.username !== undefined) user.username = nextFields.username;
  if (nextFields.avatar_url !== undefined) user.avatar_url = nextFields.avatar_url;
  if (nextFields.bio !== undefined) user.bio = nextFields.bio;
  if (nextFields.is_private !== undefined) user.is_private = Boolean(nextFields.is_private);
  if (nextFields.is_pro !== undefined) user.is_pro = nextFields.is_pro;
  if (nextFields.trial_ends_at !== undefined) user.trial_ends_at = nextFields.trial_ends_at;
  if (nextFields.google_id !== undefined) user.google_id = nextFields.google_id;
  if (nextFields.auth_provider !== undefined) user.auth_provider = nextFields.auth_provider;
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
         (SELECT COALESCE(SUM(like_count), 0)::int FROM posts WHERE user_id = $1) AS likes_count,
         (SELECT COUNT(*)::int FROM user_follows WHERE following_id = $1 AND status = 'accepted') AS followers_count,
         (SELECT COUNT(*)::int FROM user_follows WHERE follower_id = $1 AND status = 'accepted') AS following_count,
         (SELECT COUNT(*)::int FROM post_inspirations WHERE user_id = $1) AS inspirations_count`,
      [numUserId]
    );
    return rows[0];
  }

  const store = db.getJsonStore();
  const posts = (store.posts || []).filter((p) => p.user_id === numUserId);
  const drawingsCount = (store.user_library || []).filter((l) => l.user_id === numUserId).length;
  const favoritesCount = (store.favorites || []).filter((f) => f.user_id === numUserId).length;
  const likesCount = posts.reduce((sum, p) => sum + (p.like_count || 0), 0);
  const follows = store.user_follows || [];
  const followersCount = follows.filter((f) => f.following_id === numUserId && (f.status || 'accepted') === 'accepted').length;
  const followingCount = follows.filter((f) => f.follower_id === numUserId && (f.status || 'accepted') === 'accepted').length;
  const inspirationsCount = (store.post_inspirations || []).filter((i) => i.user_id === numUserId).length;

  return {
    posts_count: posts.length,
    drawings_count: drawingsCount,
    favorites_count: favoritesCount,
    likes_count: likesCount,
    followers_count: followersCount,
    following_count: followingCount,
    inspirations_count: inspirationsCount,
  };
}

async function searchUsers({ search = '', currentUserId = null, limit = 20, offset = 0 } = {}) {
  const cleanSearch = typeof search === 'string' ? search.trim().toLowerCase().replace(/^@+/, '') : '';
  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 50);
  const safeOffset = Math.max(Number(offset) || 0, 0);
  const uid = currentUserId ? Number(currentUserId) : null;

  if (db.getMode() === 'postgres') {
    const q = cleanSearch ? `%${cleanSearch}%` : '%';
    const { rows } = await db.getPool().query(
      `SELECT u.id, u.name, u.username, u.avatar_url, u.bio, u.is_pro, u.is_private,
              EXISTS (
                SELECT 1 FROM user_follows uf
                WHERE uf.follower_id = $2 AND uf.following_id = u.id AND uf.status = 'accepted'
              ) AS is_following,
              COALESCE(
                (SELECT uf.status FROM user_follows uf
                 WHERE uf.follower_id = $2 AND uf.following_id = u.id LIMIT 1),
                'none'
              ) AS follow_status
       FROM users u
       WHERE (LOWER(u.name) LIKE $1 OR LOWER(COALESCE(u.username, '')) LIKE $1)
       ORDER BY u.id DESC
       LIMIT $3 OFFSET $4`,
      [q, uid, safeLimit, safeOffset]
    );
    return rows.map((r) => ({
      ...r,
      is_private: Boolean(r.is_private),
      is_following: Boolean(r.is_following),
    }));
  }

  const store = db.getJsonStore();
  const follows = store.user_follows || [];
  let list = store.users || [];
  if (cleanSearch) {
    list = list.filter(
      (u) =>
        (u.name && u.name.toLowerCase().includes(cleanSearch)) ||
        (u.username && u.username.toLowerCase().includes(cleanSearch))
    );
  }
  return list
    .slice()
    .sort((a, b) => b.id - a.id)
    .slice(safeOffset, safeOffset + safeLimit)
    .map((u) => {
      const outgoing = uid
        ? follows.find((f) => f.follower_id === uid && f.following_id === u.id)
        : null;
      const followStatus = outgoing ? outgoing.status || 'accepted' : 'none';
      return {
        id: u.id,
        name: u.name,
        username: u.username || null,
        avatar_url: u.avatar_url || null,
        bio: u.bio || null,
        is_pro: Boolean(u.is_pro),
        is_private: Boolean(u.is_private),
        is_following: followStatus === 'accepted',
        follow_status: followStatus,
      };
    });
}

module.exports = {
  sanitizeUser,
  findByEmail,
  findById,
  findByGoogleId,
  findByUsername,
  isUsernameAvailable,
  generateUniqueUsername,
  create,
  update,
  countAll,
  searchUsers,
  getProfileCounts,
};
