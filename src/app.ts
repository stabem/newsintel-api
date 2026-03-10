import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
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
import { legalRoutes } from './routes/legal';
import { docsRoutes } from './routes/docs';

function sanitizeUrlForLogs(inputUrl: string) {
  try {
    const parsed = new URL(inputUrl, 'http://localhost');
    return parsed.pathname;
  } catch {
    const raw = String(inputUrl || '');
    const q = raw.indexOf('?');
    return q >= 0 ? raw.slice(0, q) : raw;
  }
}

export function buildApp() {
  const app = Fastify({
    logger: {
      serializers: {
        req(req) {
          return {
            method: req.method,
            url: sanitizeUrlForLogs(req.url),
            host: req.host,
            remoteAddress: req.ip,
            remotePort: req.socket?.remotePort,
          };
        },
      },
    },
  });

  app.register(cors, {
    origin: config.corsOrigin || true,
    credentials: true,
  });

  app.register(helmet, {
    contentSecurityPolicy: false,
  });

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
  app.register(legalRoutes);
  app.register(docsRoutes);

  return app;
}
