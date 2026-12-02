const db = require('../config/db');
const { HttpError } = require('../utils/params');

async function getTimestamp() {
  if (db.getMode() === 'postgres') {
    const { rows } = await db.getPool().query(
      `SELECT timestamp FROM catalog_meta WHERE key = 'catalog'`
    );
    if (rows[0]) {
      return new Date(rows[0].timestamp).toISOString();
    }
    return touchTimestamp();
  }

  const store = db.getJsonStore();
  if (!store.catalog_timestamp) {
    store.catalog_timestamp = new Date().toISOString();
    db.saveJsonStore();
  }
  return store.catalog_timestamp;
}

async function touchTimestamp() {
  if (db.getMode() === 'postgres') {
    const { rows } = await db.getPool().query(
      `INSERT INTO catalog_meta (key, timestamp)
       VALUES ('catalog', CURRENT_TIMESTAMP)
       ON CONFLICT (key) DO UPDATE SET timestamp = CURRENT_TIMESTAMP
       RETURNING timestamp`
    );
    return new Date(rows[0].timestamp).toISOString();
  }

  const store = db.getJsonStore();
  // Ensure monotonic increase even within the same millisecond in tests
  const prevMs = store.catalog_timestamp ? new Date(store.catalog_timestamp).getTime() : 0;
  const nextMs = Math.max(Date.now(), prevMs + 1);
  store.catalog_timestamp = new Date(nextMs).toISOString();
  db.saveJsonStore();
  return store.catalog_timestamp;
}

function parseClientTimestamp(value) {
  if (value === undefined || value === null || value === '') return null;
  const date = /^\d+$/.test(String(value).trim())
    ? new Date(Number(value))
    : new Date(String(value));
  if (Number.isNaN(date.getTime())) {
    throw new HttpError(400, 'Invalid timestamp format');
  }
  return date.getTime();
}

async function checkIfChanged(clientTimestampValue) {
  const serverTimestamp = await getTimestamp();
  const clientMs = parseClientTimestamp(clientTimestampValue);
  if (clientMs === null) {
    return { changed: true, timestamp: serverTimestamp };
  }
  const serverMs = new Date(serverTimestamp).getTime();
  return {
    changed: serverMs > clientMs,
    timestamp: serverTimestamp,
  };
}

module.exports = { getTimestamp, touchTimestamp, checkIfChanged };
