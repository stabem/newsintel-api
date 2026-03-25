import { config } from './config';
import { startSchedulers, stopSchedulers } from './jobs/scheduler';
import { startQueueWorkers, stopQueueWorkers } from './jobs/workers';
import { closeDbPool } from './lib/db';
import { logger } from './lib/logger';
import { captureException, flushSentry, initSentry } from './lib/sentry';
import { initTracing, shutdownTracing } from './lib/tracing';

// Tracing must be initialized before Fastify is imported so auto-instrumentation can patch modules.
initTracing();
initSentry();

const { buildApp } = require('./app') as typeof import('./app');
const app = buildApp();
let isShuttingDown = false;

async function shutdown(signal: NodeJS.Signals) {
  if (isShuttingDown) return;
  isShuttingDown = true;

  const forceExitTimer = setTimeout(() => {
    logger.error(
      { signal, component: 'shutdown', timeoutMs: config.shutdownGraceMs },
      'shutdown timeout exceeded, forcing exit',
    );
    process.exit(1);
  }, config.shutdownGraceMs);

  try {
    logger.info({ signal, component: 'shutdown' }, 'graceful shutdown started');

    await app.close();
    stopSchedulers();
    await stopQueueWorkers();
    await closeDbPool();
    await shutdownTracing();
    await flushSentry();

    clearTimeout(forceExitTimer);
    logger.info({ signal, component: 'shutdown' }, 'graceful shutdown complete');
    process.exit(0);
  } catch (err) {
    clearTimeout(forceExitTimer);
    logger.error({ err, signal, component: 'shutdown' }, 'graceful shutdown failed');
    captureException(err, { context: 'shutdown', signal });
    await shutdownTracing();
    await flushSentry();
    process.exit(1);
  }
}

async function start() {
  startSchedulers();
  void startQueueWorkers();
  await app.listen({ host: config.host, port: config.port });

  process.once('SIGTERM', () => {
    void shutdown('SIGTERM');
  });
  process.once('SIGINT', () => {
    void shutdown('SIGINT');
  });
}

start().catch(async (err) => {
  logger.fatal({ err, component: 'startup' }, 'failed to start');
  captureException(err, { context: 'startup' });
  await shutdownTracing();
  await flushSentry();
  process.exit(1);
});
