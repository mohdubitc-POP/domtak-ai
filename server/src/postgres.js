import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';

const { Pool } = pg;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PG_SCHEMA_FILE = path.join(__dirname, 'schema.postgres.sql');

let pool = null;
let writeQueue = Promise.resolve();
let tablePkMap = new Map();
let tableOrder = [];
let writeThroughEnabled = false;

const pgState = {
  configured: Boolean(process.env.DATABASE_URL || process.env.PGHOST),
  connected: false,
  tablesReady: false,
  tableCount: 0,
  hydratedRows: 0,
  seededRows: 0,
  writesCommitted: 0,
  writesFailed: 0,
  lastWriteError: null,
  error: null
};

/**
 * Dedicated Cloud SQL PostgreSQL 16 Pool for DomTak.ai (`domtak-pg`):
 * - Supports both `DATABASE_URL` and Cloud SQL Unix socket (`PGHOST=/cloudsql/...`).
 * - Caps pool at max 5 connections & 15s idle timeout for Cloud Run Scale-to-Zero.
 */
export function getPgPool() {
  if (!process.env.DATABASE_URL && !process.env.PGHOST) return null;
  if (!pool) {
    const config = process.env.DATABASE_URL
      ? {
          connectionString: process.env.DATABASE_URL,
          max: 5,
          idleTimeoutMillis: 15000,
          connectionTimeoutMillis: 10000
        }
      : {
          host: process.env.PGHOST,
          port: Number(process.env.PGPORT || 5432),
          database: process.env.PGDATABASE || 'domtak',
          user: process.env.PGUSER || 'domtak_app',
          password: process.env.PGPASSWORD || '',
          max: 5,
          idleTimeoutMillis: 15000,
          connectionTimeoutMillis: 10000
        };
    pool = new Pool(config);
    pool.on('error', (err) => {
      console.warn('[PostgreSQL] Pool idle client error:', err?.message);
    });
  }
  return pool;
}

/**
 * Inspects local SQLite schema to build an exact map of table -> primary key columns
 * and preserves table declaration order (parents before children) from schema.postgres.sql.
 */
function buildTableMetadata(rawDb) {
  const schemaSql = fs.readFileSync(PG_SCHEMA_FILE, 'utf-8');
  const order = [];
  const re = /CREATE TABLE IF NOT EXISTS\s+([a-zA-Z0-9_]+)/g;
  let m;
  while ((m = re.exec(schemaSql)) !== null) {
    if (!order.includes(m[1])) order.push(m[1]);
  }
  tableOrder = order;
  tablePkMap = new Map();

  for (const tbl of order) {
    try {
      const cols = rawDb.prepare(`PRAGMA table_info(${tbl})`).all();
      const pks = cols
        .filter((c) => Number(c.pk) > 0)
        .sort((a, b) => Number(a.pk) - Number(b.pk))
        .map((c) => c.name);
      if (pks.length > 0) tablePkMap.set(tbl, pks);
    } catch {
      // ignore if table not present
    }
  }
}

/**
 * Replaces SQLite `?` placeholders (outside single-quoted strings) with PostgreSQL `$1, $2, ...`.
 */
function replacePlaceholders(sql) {
  let out = '';
  let idx = 0;
  let inSingle = false;
  for (let i = 0; i < sql.length; i += 1) {
    const ch = sql[i];
    if (ch === "'" && sql[i - 1] !== '\\') {
      inSingle = !inSingle;
      out += ch;
    } else if (ch === '?' && !inSingle) {
      idx += 1;
      out += `$${idx}`;
    } else {
      out += ch;
    }
  }
  return out;
}

/**
 * Translates SQLite write SQL into exact PostgreSQL 16 SQL.
 */
export function translateSqliteWriteToPg(rawSql) {
  let sql = String(rawSql || '').trim();
  if (!sql) return null;

  // Only mirror DML writes (INSERT / UPDATE / DELETE)
  if (!/^(INSERT|UPDATE|DELETE)\b/i.test(sql)) return null;

  // 1) INSERT OR IGNORE INTO ... -> INSERT INTO ... ON CONFLICT DO NOTHING
  if (/^INSERT\s+OR\s+IGNORE\s+INTO\b/i.test(sql)) {
    sql = sql.replace(/^INSERT\s+OR\s+IGNORE\s+INTO\b/i, 'INSERT INTO');
    if (!/ON\s+CONFLICT/i.test(sql)) {
      sql = `${sql.replace(/;\s*$/, '')} ON CONFLICT DO NOTHING`;
    }
  }
  // 2) INSERT OR REPLACE INTO tbl (col1, col2...) VALUES (...) -> ON CONFLICT (pk) DO UPDATE SET ...
  else if (/^INSERT\s+OR\s+REPLACE\s+INTO\b/i.test(sql)) {
    const match = sql.match(/^INSERT\s+OR\s+REPLACE\s+INTO\s+([a-zA-Z0-9_]+)\s*\(([^)]+)\)/i);
    sql = sql.replace(/^INSERT\s+OR\s+REPLACE\s+INTO\b/i, 'INSERT INTO');
    if (match && !/ON\s+CONFLICT/i.test(sql)) {
      const tbl = match[1];
      const cols = match[2].split(',').map((c) => c.trim().replace(/["`]/g, ''));
      const pks = tablePkMap.get(tbl) || [cols[0]];
      const nonPkCols = cols.filter((c) => !pks.includes(c));
      const conflictTarget = pks.join(', ');
      if (nonPkCols.length > 0) {
        const setClause = nonPkCols.map((c) => `${c} = EXCLUDED.${c}`).join(', ');
        sql = `${sql.replace(/;\s*$/, '')} ON CONFLICT (${conflictTarget}) DO UPDATE SET ${setClause}`;
      } else {
        sql = `${sql.replace(/;\s*$/, '')} ON CONFLICT (${conflictTarget}) DO NOTHING`;
      }
    }
  }

  // 3) SQLite datetime('now') -> CURRENT_TIMESTAMP
  sql = sql.replace(/datetime\('now'\)/gi, 'CURRENT_TIMESTAMP');

  return replacePlaceholders(sql);
}

/**
 * Enqueues a write statement to execute sequentially against Cloud SQL PostgreSQL.
 */
export function enqueuePostgresWrite(rawSql, params = []) {
  if (!writeThroughEnabled) return;
  const activePool = getPgPool();
  if (!activePool || !pgState.connected) return;

  const pgSql = translateSqliteWriteToPg(rawSql);
  if (!pgSql) return;

  const safeParams = params.map((v) => (v === undefined ? null : v));

  writeQueue = writeQueue
    .then(async () => {
      await activePool.query(pgSql, safeParams);
      pgState.writesCommitted += 1;
    })
    .catch((err) => {
      pgState.writesFailed += 1;
      pgState.lastWriteError = err instanceof Error ? err.message : String(err);
      console.warn('[PostgreSQL write-through warning]:', pgState.lastWriteError, '| SQL:', pgSql.slice(0, 140));
    });
}

export async function flushPostgresWrites() {
  try {
    await writeQueue;
  } catch {
    // errors already handled in queue
  }
}

/**
 * Connects to Cloud SQL PostgreSQL 16, creates all 41 tables, and either:
 * - HYDRATES local SQLite from existing PostgreSQL production data (if PG already has rows), OR
 * - SEEDS PostgreSQL from local SQLite initial seed data (on very first boot).
 */
export async function bootstrapPostgresSchema(rawDb) {
  if (rawDb) buildTableMetadata(rawDb);
  const activePool = getPgPool();
  if (!activePool) {
    pgState.configured = false;
    return pgState;
  }

  pgState.configured = true;
  try {
    await activePool.query('SELECT 1');
    pgState.connected = true;

    const schemaSql = fs.readFileSync(PG_SCHEMA_FILE, 'utf-8');
    await activePool.query(schemaSql);
    pgState.tablesReady = true;
    pgState.tableCount = tableOrder.length;
    pgState.error = null;

    if (rawDb) {
      // Check if PostgreSQL already has production data (check artists, users, admin_settings)
      const [{ rows: artCnt }, { rows: usrCnt }, { rows: setCnt }] = await Promise.all([
        activePool.query('SELECT COUNT(*)::int AS cnt FROM artists'),
        activePool.query('SELECT COUNT(*)::int AS cnt FROM users'),
        activePool.query('SELECT COUNT(*)::int AS cnt FROM admin_settings')
      ]);
      const pgHasData = (artCnt[0]?.cnt || 0) > 0 || (usrCnt[0]?.cnt || 0) > 0 || (setCnt[0]?.cnt || 0) > 0;

      if (pgHasData) {
        // HYDRATE SQLite from Cloud SQL PostgreSQL (Source of Truth!)
        let hydrated = 0;
        rawDb.exec('PRAGMA foreign_keys = OFF;');
        try {
          for (const tbl of tableOrder) {
            const { rows } = await activePool.query(`SELECT * FROM ${tbl}`);
            rawDb.exec(`DELETE FROM ${tbl};`);
            if (!rows.length) continue;
            const cols = Object.keys(rows[0]);
            const placeholders = cols.map(() => '?').join(', ');
            const stmt = rawDb.prepare(`INSERT OR REPLACE INTO ${tbl} (${cols.join(', ')}) VALUES (${placeholders})`);
            for (const row of rows) {
              const vals = cols.map((c) => {
                const v = row[c];
                if (v === undefined || v === null) return null;
                if (typeof v === 'boolean') return v ? 1 : 0;
                return v;
              });
              stmt.run(...vals);
              hydrated += 1;
            }
          }
        } finally {
          rawDb.exec('PRAGMA foreign_keys = ON;');
        }
        pgState.hydratedRows = hydrated;
        console.log(`✅ Cloud SQL PostgreSQL connected (${tableOrder.length} tables) — hydrated ${hydrated} persistent rows!`);
      } else {
        // FIRST BOOT: Seed empty Cloud SQL PostgreSQL from initial SQLite seed rows
        let seeded = 0;
        for (const tbl of tableOrder) {
          let rows = [];
          try {
            rows = rawDb.prepare(`SELECT * FROM ${tbl}`).all();
          } catch {
            continue;
          }
          if (!rows.length) continue;
          const cols = Object.keys(rows[0]);
          const placeholders = cols.map((_, i) => `$${i + 1}`).join(', ');
          const pgSql = `INSERT INTO ${tbl} (${cols.join(', ')}) VALUES (${placeholders}) ON CONFLICT DO NOTHING`;
          for (const row of rows) {
            const vals = cols.map((c) => (row[c] === undefined ? null : row[c]));
            try {
              await activePool.query(pgSql, vals);
              seeded += 1;
            } catch (seedErr) {
              console.warn(`[PostgreSQL initial seed skip ${tbl}]:`, seedErr?.message);
            }
          }
        }
        pgState.seededRows = seeded;
        console.log(`✅ Cloud SQL PostgreSQL initialized (${tableOrder.length} tables) — seeded ${seeded} baseline rows!`);
      }
    }

    writeThroughEnabled = true;
  } catch (err) {
    pgState.connected = false;
    pgState.tablesReady = false;
    pgState.error = err instanceof Error ? err.message : String(err);
    console.warn('⚠️ PostgreSQL bootstrap skipped/failed (falling back to local SQLite):', pgState.error);
  }
  return pgState;
}

export function getPostgresStatus() {
  return { ...pgState };
}
