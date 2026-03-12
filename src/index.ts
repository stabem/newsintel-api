import { initSentry, captureException, flushSentry } from './lib/sentry';

initSentry();

import { buildApp } from './app';
import { config } from './config';
import { startSchedulers } from './jobs/scheduler';
import { startQueueWorkers } from './jobs/workers';

async function start() {
  const app = buildApp();
  startSchedulers();
  void startQueueWorkers();
  await app.listen({ host: config.host, port: config.port });
}

start().catch(async (err) => {
  console.error(err);
  captureException(err, { context: 'startup' });
  await flushSentry();
  process.exit(1);
});
