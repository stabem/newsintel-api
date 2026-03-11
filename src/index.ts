import { buildApp } from './app';
import { config } from './config';
import { startSchedulers } from './jobs/scheduler';
import { startQueueWorkers } from './jobs/workers';
import { formatXProxyDiagnosticsLog, runXProxyDiagnostics } from './services/xProxyDiagnostics';

async function start() {
  const app = buildApp();

  if (config.xProxyDiagnosticsOnStartup && config.xScraperProxyUrl) {
    const diag = await runXProxyDiagnostics({
      enabled: true,
      proxyUrl: config.xScraperProxyUrl,
      timeoutMs: config.xProxyDiagnosticsTimeoutMs,
    });
    console.info(formatXProxyDiagnosticsLog(diag));
  }

  startSchedulers();
  void startQueueWorkers();
  await app.listen({ host: config.host, port: config.port });
}

start().catch((err) => {
  console.error(err);
  process.exit(1);
});
