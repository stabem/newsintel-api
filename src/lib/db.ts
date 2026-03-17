import { Pool } from 'pg';
import { config } from '../config';

let pool: Pool | null = null;

export function getDbPool() {
  if (!pool) {
    if (!config.databaseUrl) throw new Error('DATABASE_URL is not configured');
    pool = new Pool({
      connectionString: config.databaseUrl,
      ...(config.dbSsl ? { ssl: { rejectUnauthorized: config.dbSslRejectUnauthorized } } : {}),
    });
  }
  return pool;
}
