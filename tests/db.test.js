const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const pg = require('pg');

const dbPath = require.resolve('../src/config/db');
const envPath = require.resolve('../src/config/env');
const schemaPath = path.resolve(__dirname, '../src/models/schema.sql');

function loadDbWithMockPool(mockPoolFactory, envOverrides = {}) {
  delete require.cache[dbPath];
  delete require.cache[envPath];

  const OriginalPool = pg.Pool;
  pg.Pool = mockPoolFactory;

  const prevEnv = {};
  for (const [k, v] of Object.entries(envOverrides)) {
    prevEnv[k] = process.env[k];
    if (v === undefined) {
      delete process.env[k];
    } else {
      process.env[k] = v;
    }
  }

  const db = require('../src/config/db');

  return {
    db,
    restore() {
      pg.Pool = OriginalPool;
      delete require.cache[dbPath];
      delete require.cache[envPath];
      for (const [k, v] of Object.entries(prevEnv)) {
        if (v === undefined) {
          delete process.env[k];
        } else {
          process.env[k] = v;
        }
      }
    },
  };
}

describe('Database startup schema migration', () => {
  let cleanup = null;

  afterEach(() => {
    if (cleanup) {
      cleanup();
      cleanup = null;
    }
  });

  it('runs schema.sql automatically on initConnection in postgres mode', async () => {
    const queries = [];
    const mockPool = function MockPool() {
      return {
        async query(sql) {
          queries.push(sql);
          return { rows: [] };
        },
        async end() {},
      };
    };

    const ctx = loadDbWithMockPool(mockPool, { DB_MODE: 'postgres', DB_FALLBACK: 'false' });
    cleanup = ctx.restore;

    const mode = await ctx.db.initConnection();
    assert.equal(mode, 'postgres');
    assert.equal(queries.length, 2);
    assert.equal(queries[0], 'SELECT 1');

    const expectedSchema = fs.readFileSync(schemaPath, 'utf8');
    assert.equal(queries[1], expectedSchema);
    assert.match(queries[1], /CREATE TABLE IF NOT EXISTS comments/);
    assert.match(queries[1], /ALTER TABLE users ADD COLUMN IF NOT EXISTS username/);
  });

  it('propagates migration errors instead of falling back to json store', async () => {
    const mockPool = function MockPool() {
      return {
        async query(sql) {
          if (sql === 'SELECT 1') return { rows: [] };
          throw new Error('permission denied for table users');
        },
        async end() {},
      };
    };

    const ctx = loadDbWithMockPool(mockPool, { DB_MODE: 'postgres', DB_FALLBACK: 'true' });
    cleanup = ctx.restore;

    await assert.rejects(() => ctx.db.initConnection(), /permission denied for table users/);
    assert.equal(ctx.db.getMode(), 'postgres');
  });

  it('falls back to json without running schema.sql when postgres is unreachable', async () => {
    const queries = [];
    let ended = false;
    const mockPool = function MockPool() {
      return {
        async query(sql) {
          queries.push(sql);
          throw new Error('connect ECONNREFUSED');
        },
        async end() {
          ended = true;
        },
      };
    };

    const ctx = loadDbWithMockPool(mockPool, { DB_MODE: 'postgres', DB_FALLBACK: 'true' });
    cleanup = ctx.restore;

    const mode = await ctx.db.initConnection();
    assert.equal(mode, 'json');
    assert.equal(ended, true);
    assert.deepEqual(queries, ['SELECT 1']);
  });
});
