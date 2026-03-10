import Fastify from 'fastify';
import rateLimit from '@fastify/rate-limit';
import { config } from './config';
import { healthzRoutes } from './routes/healthz';
import { profileRoutes } from './routes/profile';
import { briefingRoutes } from './routes/briefing';
import { sourceRoutes } from './routes/sources';
import { newsRoutes } from './routes/news';
import { openapiRoutes } from './routes/openapi';
import { opsRoutes } from './routes/ops';
import { oauthRoutes } from './routes/oauth';
import { hooksRoutes } from './routes/hooks';
import { metricsRoutes } from './routes/metrics';
import { keyRoutes } from './routes/keys';
import { portalRoutes } from './routes/portal';

export function buildApp() {
  const app = Fastify({ logger: true });

  app.register(rateLimit, {
    max: config.rateLimitMax,
    timeWindow: `${config.rateLimitWindowSec} seconds`,
    skipOnError: true,
  });

  app.register(healthzRoutes);
  app.register(profileRoutes);
  app.register(briefingRoutes);
  app.register(sourceRoutes);
  app.register(newsRoutes);
  app.register(openapiRoutes);
  app.register(opsRoutes);
  app.register(oauthRoutes);
  app.register(hooksRoutes);
  app.register(metricsRoutes);
  app.register(keyRoutes);
  app.register(portalRoutes);

  return app;
}
