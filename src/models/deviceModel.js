const db = require('../config/db');

const VALID_PLATFORMS = new Set(['android', 'ios', 'web']);

function ensureJsonDevices(store) {
  store.user_devices = store.user_devices || [];
  store.counters = store.counters || {};
  store.counters.user_devices = store.counters.user_devices || 0;
}

function normalizeToken(rawToken) {
  if (typeof rawToken !== 'string') return null;
  const trimmed = rawToken.trim();
  if (!trimmed || trimmed.length > 4096) return null;
  return trimmed;
}

function normalizePlatform(rawPlatform) {
  if (rawPlatform === undefined || rawPlatform === null || rawPlatform === '') {
    return 'android';
  }
  const normalized = String(rawPlatform).trim().toLowerCase();
  return VALID_PLATFORMS.has(normalized) ? normalized : null;
}

async function registerDevice({ userId, token, platform = 'android' }) {
  const numUserId = Number(userId);
  const cleanToken = normalizeToken(token);
  if (!cleanToken) {
    const err = new Error('Valid device token is required');
    err.statusCode = 422;
    throw err;
  }

  const cleanPlatform = normalizePlatform(platform);
  if (!cleanPlatform) {
    const err = new Error('platform must be one of: android, ios, web');
    err.statusCode = 400;
    throw err;
  }

  if (db.getMode() === 'postgres') {
    const { rows } = await db.getPool().query(
      `INSERT INTO user_devices (user_id, token, platform)
       VALUES ($1, $2, $3)
       ON CONFLICT (token)
       DO UPDATE SET
         user_id = EXCLUDED.user_id,
         platform = EXCLUDED.platform,
         updated_at = CURRENT_TIMESTAMP
       RETURNING *`,
      [numUserId, cleanToken, cleanPlatform]
    );
    return rows[0];
  }

  const store = db.getJsonStore();
  ensureJsonDevices(store);
  const now = new Date().toISOString();
  let entry = store.user_devices.find((d) => d.token === cleanToken);

  if (entry) {
    entry.user_id = numUserId;
    entry.platform = cleanPlatform;
    entry.updated_at = now;
  } else {
    store.counters.user_devices += 1;
    entry = {
      id: store.counters.user_devices,
      user_id: numUserId,
      token: cleanToken,
      platform: cleanPlatform,
      created_at: now,
      updated_at: now,
    };
    store.user_devices.push(entry);
  }
  db.saveJsonStore();
  return entry;
}

async function unregisterDevice({ userId, token }) {
  const numUserId = Number(userId);
  const cleanToken = normalizeToken(token);
  if (!cleanToken) {
    const err = new Error('Valid device token is required');
    err.statusCode = 422;
    throw err;
  }

  if (db.getMode() === 'postgres') {
    const { rowCount } = await db.getPool().query(
      'DELETE FROM user_devices WHERE user_id = $1 AND token = $2',
      [numUserId, cleanToken]
    );
    return rowCount > 0;
  }

  const store = db.getJsonStore();
  ensureJsonDevices(store);
  const before = store.user_devices.length;
  store.user_devices = store.user_devices.filter(
    (d) => !(d.user_id === numUserId && d.token === cleanToken)
  );
  const removed = store.user_devices.length !== before;
  if (removed) db.saveJsonStore();
  return removed;
}

async function getTokensByUser(userId) {
  const numUserId = Number(userId);
  if (!numUserId) return [];

  if (db.getMode() === 'postgres') {
    const { rows } = await db.getPool().query(
      'SELECT token FROM user_devices WHERE user_id = $1',
      [numUserId]
    );
    return rows.map((r) => r.token);
  }

  const store = db.getJsonStore();
  ensureJsonDevices(store);
  return store.user_devices.filter((d) => d.user_id === numUserId).map((d) => d.token);
}

async function removeTokens(tokens) {
  const list = [...new Set((tokens || []).filter((t) => typeof t === 'string' && t.trim()))];
  if (list.length === 0) return 0;

  if (db.getMode() === 'postgres') {
    const { rowCount } = await db.getPool().query(
      'DELETE FROM user_devices WHERE token = ANY($1::text[])',
      [list]
    );
    return rowCount;
  }

  const store = db.getJsonStore();
  ensureJsonDevices(store);
  const removeSet = new Set(list);
  const before = store.user_devices.length;
  store.user_devices = store.user_devices.filter((d) => !removeSet.has(d.token));
  const removed = before - store.user_devices.length;
  if (removed > 0) db.saveJsonStore();
  return removed;
}

module.exports = {
  registerDevice,
  unregisterDevice,
  getTokensByUser,
  removeTokens,
  VALID_PLATFORMS,
};
