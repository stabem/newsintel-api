import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import Fastify from 'fastify';
import { config } from './config';
import { briefingRoutes } from './routes/briefing';
import { docsRoutes } from './routes/docs';
import { healthzRoutes } from './routes/healthz';
import { hooksRoutes } from './routes/hooks';
import { keyRoutes } from './routes/keys';
import { legalRoutes } from './routes/legal';
import { metricsRoutes } from './routes/metrics';
import { newsRoutes } from './routes/news';
import { oauthRoutes } from './routes/oauth';
import { openapiRoutes } from './routes/openapi';
import { opsRoutes } from './routes/ops';
import { portalRoutes } from './routes/portal';
import { profileRoutes } from './routes/profile';
import { sourceRoutes } from './routes/sources';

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
    bodyLimit: config.bodyLimit,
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
    origin: config.corsOrigin || false,
    credentials: Boolean(config.corsOrigin),
  });

  app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'https:'],
        connectSrc: ["'self'"],
        fontSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
      },
    },
  });

  app.register(rateLimit, {
    max: config.rateLimitMax,
    timeWindow: `${config.rateLimitWindowSec} seconds`,
  });

  // Infrastructure / UI / user-facing routes — no version prefix
  app.register(healthzRoutes);
  app.register(openapiRoutes);
  app.register(portalRoutes);
  app.register(legalRoutes);
  app.register(docsRoutes);
  app.register(oauthRoutes);

  // Versioned API routes under /v1
  app.register(profileRoutes, { prefix: '/v1' });
  app.register(briefingRoutes, { prefix: '/v1' });
  app.register(sourceRoutes, { prefix: '/v1' });
  app.register(newsRoutes, { prefix: '/v1' });
  app.register(opsRoutes, { prefix: '/v1' });
  app.register(hooksRoutes, { prefix: '/v1' });
  app.register(metricsRoutes, { prefix: '/v1' });
  app.register(keyRoutes, { prefix: '/v1' });

  // Backward-compatible aliases: old unprefixed paths redirect to /v1/*
  const legacyApiPrefixes = ['/profile', '/briefing', '/sources', '/news', '/ops', '/hooks', '/metrics', '/keys'];

  app.addHook('onRequest', async (request, reply) => {
    const url = request.url;
    const matched = legacyApiPrefixes.find((p) => url === p || url.startsWith(`${p}/`) || url.startsWith(`${p}?`));
    if (matched) {
      const newUrl = `/v1${url}`;
      return reply.redirect(newUrl);
    }
  });

  return app;
}
