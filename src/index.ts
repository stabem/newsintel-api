import { buildApp } from './app';
import { config } from './config';

async function start() {
  const app = buildApp();
  await app.listen({ host: config.host, port: config.port });
}

start().catch((err) => {
  console.error(err);
  process.exit(1);
});
