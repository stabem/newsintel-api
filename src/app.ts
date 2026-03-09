import Fastify from 'fastify';
import { healthzRoutes } from './routes/healthz';
import { profileRoutes } from './routes/profile';
import { briefingRoutes } from './routes/briefing';
import { sourceRoutes } from './routes/sources';
import { newsRoutes } from './routes/news';
import { openapiRoutes } from './routes/openapi';

export function buildApp() {
  const app = Fastify({ logger: true });

  app.register(healthzRoutes);
  app.register(profileRoutes);
  app.register(briefingRoutes);
  app.register(sourceRoutes);
  app.register(newsRoutes);
  app.register(openapiRoutes);

  return app;
}
