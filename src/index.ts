import { initSentry, captureException, flushSentry } from './lib/sentry';

initSentry();

import { buildApp } from './app';
import { config } from './config';
import { startSchedulers } from './jobs/scheduler';
import { startQueueWorkers } from './jobs/workers';
import { logger } from './lib/logger';

async function start() {
  const app = buildApp();
  startSchedulers();
  void startQueueWorkers();
  await app.listen({ host: config.host, port: config.port });
}

start().catch(async (err) => {
  logger.fatal({ err, component: 'startup' }, 'failed to start');
  captureException(err, { context: 'startup' });
  await flushSentry();
  process.exit(1);
});
