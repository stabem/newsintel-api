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
  app.get('/', async (_request, reply) => {
    const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>NewsIntel API</title>
  <style>
    :root { color-scheme: dark; }
    body { margin: 0; font-family: Inter, system-ui, sans-serif; background: #0b1020; color: #e5e7eb; }
    .wrap { max-width: 820px; margin: 0 auto; padding: 72px 24px; }
    h1 { font-size: 44px; line-height: 1.1; margin: 0 0 16px; }
    p { color: #a5b4fc; font-size: 18px; line-height: 1.7; max-width: 60ch; }
    .actions { display: flex; gap: 12px; flex-wrap: wrap; margin-top: 28px; }
    a.btn { display: inline-flex; align-items: center; justify-content: center; padding: 12px 18px; border-radius: 12px; text-decoration: none; font-weight: 600; }
    a.primary { background: #6366f1; color: white; }
    a.secondary { border: 1px solid #334155; color: #e5e7eb; }
    .meta { margin-top: 28px; color: #94a3b8; font-size: 14px; }
  </style>
</head>
<body>
  <main class="wrap">
    <h1>NewsIntel API</h1>
    <p>Free-first personalized news briefing API with a self-serve portal, docs, and OpenAPI schema.</p>
    <div class="actions">
      <a class="btn primary" href="/portal">Open Portal</a>
      <a class="btn secondary" href="/docs">Read Docs</a>
      <a class="btn secondary" href="https://github.com/stabem/newsintel-api">GitHub</a>
    </div>
    <div class="meta">Health: <a href="/healthz">/healthz</a> · OpenAPI: <a href="/openapi.json">/openapi.json</a></div>
  </main>
</body>
</html>`;
    reply.header('cache-control', 'no-store');
    return reply.type('text/html; charset=utf-8').send(html);
  });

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
