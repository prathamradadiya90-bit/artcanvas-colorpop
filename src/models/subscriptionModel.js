const db = require('../config/db');

async function findActiveByUser(userId) {
  const numUserId = Number(userId);
  if (db.getMode() === 'postgres') {
    const { rows } = await db.getPool().query(
      `SELECT * FROM subscriptions
       WHERE user_id = $1 AND status IN ('active', 'trial') AND ends_at > CURRENT_TIMESTAMP
       ORDER BY ends_at DESC LIMIT 1`,
      [numUserId]
    );
    return rows[0] || null;
  }
  const now = Date.now();
  return (
    db
      .getJsonStore()
      .subscriptions.filter(
        (s) =>
          s.user_id === numUserId &&
          (s.status === 'active' || s.status === 'trial') &&
          new Date(s.ends_at).getTime() > now
      )
      .sort((a, b) => new Date(b.ends_at) - new Date(a.ends_at))[0] || null
  );
}

async function create({ userId, planCode, planName, priceInr, status, endsAt }) {
  const numUserId = Number(userId);
  if (db.getMode() === 'postgres') {
    const { rows } = await db.getPool().query(
      `INSERT INTO subscriptions (user_id, plan_code, plan_name, price_inr, status, ends_at)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [numUserId, planCode, planName, Number(priceInr), status, endsAt]
    );
    return rows[0];
  }
  const store = db.getJsonStore();
  const now = new Date().toISOString();
  store.counters.subscriptions += 1;
  const sub = {
    id: store.counters.subscriptions,
    user_id: numUserId,
    plan_code: planCode,
    plan_name: planName,
    price_inr: Number(priceInr),
    status,
    starts_at: now,
    ends_at: new Date(endsAt).toISOString(),
    created_at: now,
  };
  store.subscriptions.push(sub);
  db.saveJsonStore();
  return sub;
}

async function countActive() {
  if (db.getMode() === 'postgres') {
    const { rows } = await db.getPool().query(
      `SELECT COUNT(*)::int AS count FROM subscriptions WHERE status IN ('active', 'trial') AND ends_at > CURRENT_TIMESTAMP`
    );
    return rows[0].count;
  }
  const now = Date.now();
  return db
    .getJsonStore()
    .subscriptions.filter(
      (s) => (s.status === 'active' || s.status === 'trial') && new Date(s.ends_at).getTime() > now
    ).length;
}

async function hasUsedTrial(userId) {
  const numUserId = Number(userId);
  if (db.getMode() === 'postgres') {
    const { rows } = await db.getPool().query(
      `SELECT 1 FROM subscriptions WHERE user_id = $1 AND status = 'trial' LIMIT 1`,
      [numUserId]
    );
    return rows.length > 0;
  }
  return db.getJsonStore().subscriptions.some((s) => s.user_id === numUserId && s.status === 'trial');
}

module.exports = { findActiveByUser, hasUsedTrial, create, countActive };
