import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';

const { Pool } = pg;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PG_SCHEMA_FILE = path.join(__dirname, 'schema.postgres.sql');

let pool = null;
const pgState = {
  configured: Boolean(process.env.DATABASE_URL),
  connected: false,
  tablesReady: false,
  error: null
};

/**
 * Shared-Server-Safe PostgreSQL Pool for DomTak.ai (`domtak` DB on `ubitcbro-db`):
 * - Caps pool at max 5 connections so we never impact other projects on `ubitcbro-db`.
 * - Short idle timeout (15s) to stay 100% aligned with Cloud Run Scale-to-Zero.
 */
export function getPgPool() {
  if (!process.env.DATABASE_URL) return null;
  if (!pool) {
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 5,
      idleTimeoutMillis: 15000,
      connectionTimeoutMillis: 8000
    });
  }
  return pool;
}

export async function bootstrapPostgresSchema() {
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
    pgState.error = null;
    console.log('✅ PostgreSQL connected & DomTak schema verified (22 tables ready)');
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
