import { readFileSync } from 'node:fs';
import { Pool } from 'pg';
import { config } from '../config';
import { logger } from './logger';

let pool: Pool | null = null;

function buildSslConfig(): false | { rejectUnauthorized: boolean; ca?: string } {
  if (!config.dbSsl) return false;

  if (!config.dbSslRejectUnauthorized) {
    logger.warn(
      { component: 'db' },
      'DB_SSL_REJECT_UNAUTHORIZED=false — TLS certificate validation disabled (MITM risk)',
    );
  }

  return {
    rejectUnauthorized: config.dbSslRejectUnauthorized,
    ...(config.dbSslCa ? { ca: readFileSync(config.dbSslCa, 'utf8') } : {}),
  };
}

export function getDbPool() {
  if (!pool) {
    if (!config.databaseUrl) throw new Error('DATABASE_URL is not configured');
    const ssl = buildSslConfig();
    pool = new Pool({
      connectionString: config.databaseUrl,
      ...(ssl ? { ssl } : {}),
    });
  }
  return pool;
}

export async function closeDbPool() {
  if (!pool) return;
  await pool.end();
  pool = null;
}
