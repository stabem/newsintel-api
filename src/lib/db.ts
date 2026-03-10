import { Pool } from 'pg';
import { config } from '../config';

let pool: Pool | null = null;

export function getDbPool() {
  if (!pool) {
    if (!config.databaseUrl) throw new Error('DATABASE_URL is not configured');
    pool = new Pool({
      connectionString: config.databaseUrl,
      max: config.dbPoolMax,
      idleTimeoutMillis: config.dbPoolIdleTimeoutMs,
      connectionTimeoutMillis: config.dbPoolConnectionTimeoutMs,
      statement_timeout: config.dbStatementTimeoutMs,
    });
    pool.on('error', (err) => {
      console.error('[db] idle client error', err);
    });
  }
  return pool;
}
