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

start().catch((err) => {
  console.error(err);
  process.exit(1);
});
