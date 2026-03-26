import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyError } from 'fastify';
import { config } from './config';
import { observeHttpRequest } from './lib/metrics';
import { captureException } from './lib/sentry';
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

const REQUEST_START_TIME_MS = Symbol('requestStartTimeMs');

type DeprecationNotice = {
  successorPath: string;
  sunset?: string;
};

const LEGACY_API_DEPRECATIONS: Record<string, DeprecationNotice> = {
  '/profile': { successorPath: '/v1/profile' },
  '/briefing': { successorPath: '/v1/briefing' },
  '/sources': { successorPath: '/v1/sources' },
  '/news': { successorPath: '/v1/news' },
  '/ops': { successorPath: '/v1/ops' },
  '/hooks': { successorPath: '/v1/hooks' },
  '/metrics': { successorPath: '/v1/metrics' },
  '/keys': { successorPath: '/v1/keys' },
};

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
    origin: config.corsOrigin,
    credentials: config.corsOrigin !== false,
  });

  app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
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
    skipOnError: false,
  });

  // Capture unhandled 5xx errors in Sentry (no-op when SENTRY_DSN is unset)
  app.setErrorHandler<FastifyError>(async (error, request, reply) => {
    const statusCode = error.statusCode ?? 500;

    if (statusCode >= 500) {
      captureException(error, {
        component: 'http',
        route: sanitizeUrlForLogs(request.url),
        method: request.method,
        statusCode: String(statusCode),
      });
    }

    reply.code(statusCode).send({
      success: false,
      error: {
        code: error.code || 'internal_error',
        message: statusCode >= 500 ? 'Internal server error' : error.message,
      },
    });
  });

  // Infrastructure / UI / user-facing routes — no version prefix
  app.get('/', async (_request, reply) => reply.redirect('/portal'));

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
  const deprecationsByPrefix = Object.fromEntries(
    Object.entries(LEGACY_API_DEPRECATIONS).map(([prefix, notice]) => [
      prefix,
      {
        ...notice,
        sunset: notice.sunset ?? config.legacyApiSunset,
      },
    ]),
  ) as Record<string, DeprecationNotice>;

  const legacyApiPrefixes = Object.keys(deprecationsByPrefix);

  app.addHook('onRequest', async (request, reply) => {
    (request as any)[REQUEST_START_TIME_MS] = Date.now();

    const url = request.url;
    const matchedPrefix = legacyApiPrefixes.find(
      (p) => url === p || url.startsWith(`${p}/`) || url.startsWith(`${p}?`),
    );
    if (matchedPrefix) {
      const deprecation = deprecationsByPrefix[matchedPrefix];
      const successorUrl = `${deprecation.successorPath}${url.slice(matchedPrefix.length)}`;

      reply.header('Deprecation', 'true');
      reply.header('Link', `<${deprecation.successorPath}>; rel="successor-version"`);
      if (deprecation.sunset) {
        reply.header('Sunset', deprecation.sunset);
      }

      return reply.redirect(successorUrl);
    }
  });

  app.addHook('onResponse', async (request, reply) => {
    const startedAt = (request as any)[REQUEST_START_TIME_MS] || Date.now();
    const latencySeconds = Math.max((Date.now() - startedAt) / 1000, 0);
    const normalizedRoute = request.routeOptions?.url || '__unmatched';

    observeHttpRequest(request.method, normalizedRoute, reply.statusCode, latencySeconds);
  });

  return app;
}
