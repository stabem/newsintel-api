import { buildApp } from './app';
import { config } from './config';
import { startSchedulers } from './jobs/scheduler';
import { startQueueWorkers } from './jobs/workers';
import { getBoss } from './jobs/queue';
import { getDbPool } from './lib/db';
import { getRedis } from './lib/cache';

async function start() {
  const app = buildApp();
  startSchedulers();
  void startQueueWorkers();
  await app.listen({ host: config.host, port: config.port });

  const shutdown = async (signal: string) => {
    console.log(`[shutdown] ${signal} received, draining...`);
    try { await app.close(); } catch (e) { console.error('[shutdown] app close error', e); }
    try { const b = await getBoss(); if (b) await b.stop({ graceful: true, timeout: 10_000 }); } catch { /* ignore */ }
    try { const redis = getRedis(); await redis.quit(); } catch { /* ignore */ }
    try { const pool = getDbPool(); await pool.end(); } catch { /* ignore */ }
    console.log('[shutdown] clean exit');
    process.exit(0);
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

process.on('unhandledRejection', (reason) => {
  console.error('[fatal] unhandled rejection', reason);
  process.exit(1);
});

start().catch((err) => {
  console.error(err);
  process.exit(1);
});
