const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
const env = require('./env');
const logger = require('../utils/logger');
const { createSeedState } = require('../models/seedData');

const JSON_DB_PATH = path.resolve(process.cwd(), 'data', 'db.json');
const SCHEMA_PATH = path.resolve(__dirname, '..', 'models', 'schema.sql');

let pool = null;
let activeMode = env.db.mode === 'json' ? 'json' : 'postgres';
let jsonState = null;

function loadJsonStore() {
  if (jsonState) return jsonState;
  const dir = path.dirname(JSON_DB_PATH);
  fs.mkdirSync(dir, { recursive: true });
  if (fs.existsSync(JSON_DB_PATH)) {
    jsonState = JSON.parse(fs.readFileSync(JSON_DB_PATH, 'utf8'));
  } else {
    jsonState = createSeedState();
    fs.writeFileSync(JSON_DB_PATH, JSON.stringify(jsonState, null, 2));
  }
  return jsonState;
}

function saveJsonStore() {
  if (!jsonState) return;
  const dir = path.dirname(JSON_DB_PATH);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(JSON_DB_PATH, JSON.stringify(jsonState, null, 2));
}

async function runSchemaMigrations(targetPool = pool) {
  if (!targetPool) return;
  const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf8');
  await targetPool.query(schemaSql);
  logger.info('PostgreSQL schema verified/migrated');
}

async function initConnection({ runMigrations = true } = {}) {
  if (env.db.mode === 'json') {
    activeMode = 'json';
    loadJsonStore();
    logger.info('Database running in JSON store mode (data/db.json)');
    return activeMode;
  }

  const useSsl =
    process.env.DB_SSL === 'true' ||
    (env.db.connectionString && env.db.connectionString.includes('sslmode=require'));

  const poolConfig = env.db.connectionString
    ? {
        connectionString: env.db.connectionString,
        ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
        connectionTimeoutMillis: 10000,
      }
    : {
        host: env.db.host,
        port: env.db.port,
        database: env.db.database,
        user: env.db.user,
        password: env.db.password,
        ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
        connectionTimeoutMillis: 5000,
      };

  pool = new Pool(poolConfig);

  try {
    await pool.query('SELECT 1');
    activeMode = 'postgres';
    logger.info(`Connected to PostgreSQL (${env.db.database})`);
  } catch (err) {
    if (env.db.fallback) {
      logger.warn(`PostgreSQL unavailable (${err.message}). Falling back to JSON store (data/db.json).`);
      await pool.end().catch(() => {});
      pool = null;
      activeMode = 'json';
      loadJsonStore();
    } else {
      throw err;
    }
  }

  if (activeMode === 'postgres' && runMigrations) {
    await runSchemaMigrations(pool);
  }

  return activeMode;
}

function getMode() {
  return activeMode;
}

function getPool() {
  return pool;
}

function getJsonStore() {
  return loadJsonStore();
}

function resetJsonStore() {
  jsonState = createSeedState();
  saveJsonStore();
  return jsonState;
}

module.exports = {
  initConnection,
  runSchemaMigrations,
  getMode,
  getPool,
  getJsonStore,
  saveJsonStore,
  resetJsonStore,
};
