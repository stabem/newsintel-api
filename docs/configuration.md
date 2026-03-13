# Configuration Reference

All configuration is via environment variables. Copy `.env.example` to `.env` for local development.

## Core

| Variable | Required | Default | Description |
|---|---|---|---|
| `PORT` | No | `8090` | HTTP server port |
| `HOST` | No | `0.0.0.0` | HTTP bind host |
| `API_KEYS` | Yes | `dev-newsintel-key` | Comma-separated global API keys (required in non-test env) |
| `WORKSPACE_API_KEYS` | No | _(empty)_ | Per-workspace keys in format `workspace:key1\|key2,workspace2:key3` |
| `DEFAULT_WORKSPACE_ID` | No | `default` | Workspace used when `x-workspace-id` header is absent |
| `DATABASE_URL` | Yes (for persistence/queue) | _(empty)_ | PostgreSQL connection string |
| `REDIS_URL` | Yes (for caching) | _(empty)_ | Redis connection string |
| `CORS_ORIGIN` | No | _(empty)_ | CORS origin allowlist (empty = allow all) |

## Briefing

| Variable | Required | Default | Description |
|---|---|---|---|
| `NEWS_BRIEFING_SIZE` | No | `15` | Default briefing item limit |
| `BRIEFING_CACHE_TTL_SEC` | No | `3600` | Redis cache TTL for briefing payloads |
| `BRIEFING_SOURCE_MIN_RELIABILITY` | No | `0.7` | Source-quality gate threshold (`reliability_score >= threshold`) |
| `BRIEFING_BIAS_TARGETS` | No | `left,center,right` | Target bias labels required by diversity gate |
| `BRIEFING_BIAS_STRICT` | No | `false` | If `true`, returns degraded payload when diversity targets are unmet |

## Rate Limiting

| Variable | Required | Default | Description |
|---|---|---|---|
| `RATE_LIMIT_MAX` | No | `120` | Max requests in rate-limit window |
| `RATE_LIMIT_WINDOW_SEC` | No | `60` | Rate-limit window in seconds |

## API Lifecycle / Deprecation

| Variable | Required | Default | Description |
|---|---|---|---|
| `LEGACY_API_SUNSET` | No | _(empty)_ | Optional Sunset date for legacy unversioned aliases (`/briefing`, `/profile`, etc.). Accepts parseable datetime and emits RFC 8594 `Sunset` HTTP-date header on redirects. |

## News Providers

| Variable | Required | Default | Description |
|---|---|---|---|
| `GUARDIAN_API_KEY` | No | _(empty)_ | Enables Guardian provider when set |
| `NITTER_BASE_URLS` | No | `https://nitter.net,https://nitter.poast.org` | Nitter mirrors for `x-browser` profile sync |
| `NEWSINTEL_DISABLE_REMOTE_FETCH` | No | `true` in test | If `true`, uses deterministic mock/news fallback |

## Image Enrichment

| Variable | Required | Default | Description |
|---|---|---|---|
| `IMAGE_ENRICHMENT_TIMEOUT_MS` | No | `1200` | Timeout per image enrichment attempt (min 200ms) |
| `IMAGE_ENRICHMENT_MAX_ITEMS_PER_RESPONSE` | No | `24` | Max items enriched per response |
| `IMAGE_ENRICHMENT_CACHE_TTL_SEC` | No | `900` | Redis cache TTL for enriched images |

## Security & Auth

| Variable | Required | Default | Description |
|---|---|---|---|
| `OPS_ADMIN_KEY` | Yes (for `/ops/status`) | `dev-ops-admin-key` | Admin secret for `x-ops-admin-key` header |
| `TOKEN_ENCRYPTION_SECRET` | Yes (non-test) | `dev-token-encryption-secret-change-me` | AES-256-GCM key derivation secret for token encryption at rest |

## X.com OAuth2 PKCE

| Variable | Required | Default | Description |
|---|---|---|---|
| `X_OAUTH_CLIENT_ID` | Yes (for OAuth) | `dev-x-client-id` | X.com OAuth2 client ID |
| `X_OAUTH_CLIENT_SECRET` | Optional | _(empty)_ | X.com OAuth2 client secret (confidential client) |
| `X_OAUTH_REDIRECT_URI` | Recommended | _(empty)_ | Default callback URI |
| `X_OAUTH_AUTHORIZE_URL` | No | `https://x.com/i/oauth2/authorize` | Authorization endpoint |
| `X_OAUTH_TOKEN_URL` | No | `https://api.x.com/2/oauth2/token` | Token endpoint |
| `X_OAUTH_SCOPES` | No | `tweet.read users.read follows.read offline.access` | Space-separated OAuth scopes |
| `X_OAUTH_STATE_TTL_SEC` | No | `600` | Pending OAuth state TTL (anti-CSRF window) |

## X Social Graph Sync

| Variable | Required | Default | Description |
|---|---|---|---|
| `X_FOLLOWING_PAGE_SIZE` | No | `100` | Max follows fetched per X API page |
| `X_FOLLOWING_MAX_PAGES` | No | `5` | Max pages to fetch per sync run |
| `X_FOLLOWING_MAX_USERS` | No | `500` | Hard cap for follows consumed per sync run |

## Scheduler

| Variable | Required | Default | Description |
|---|---|---|---|
| `SCHEDULER_ENABLED` | No | `true` | Enables background scheduler jobs on API startup |
| `SCHEDULER_SYNC_DAILY_CRON` | No | `0 7 * * *` | Cron expression for daily profile sync job |
| `SCHEDULER_SYNC_DAILY_INTERVAL_MS` | No | `0` | If `> 0`, uses interval mode instead of cron |
| `SCHEDULER_SYNC_DAILY_USER_KEY` | No | `u_system_daily` | User key used by scheduler daily sync |
| `SCHEDULER_SYNC_DAILY_FREE_TEXT` | No | `ai,macro,crypto,markets` | `free_text` seed sent to daily sync |
| `SCHEDULER_BRIEFING_PREWARM_CRON` | No | `30 7 * * *` | Cron expression for briefing prewarm job |
| `SCHEDULER_BRIEFING_PREWARM_INTERVAL_MS` | No | `0` | If `> 0`, uses interval mode for prewarm |
| `SCHEDULER_BRIEFING_PREWARM_WORKSPACE_ID` | No | `default` | Workspace used for prewarm |
| `SCHEDULER_BRIEFING_PREWARM_USER_KEY` | No | `u_system_daily` | User key used for prewarm |
| `SCHEDULER_BRIEFING_PREWARM_TOPICS` | No | `ai,macro,crypto,markets` | Topics sent to prewarm request |
| `SCHEDULER_RETRY_MAX_ATTEMPTS` | No | `3` | Max attempts for each scheduler job |
| `SCHEDULER_RETRY_INITIAL_BACKOFF_MS` | No | `500` | First retry backoff delay |
| `SCHEDULER_RETRY_MAX_BACKOFF_MS` | No | `10000` | Upper cap for retry backoff |
| `SCHEDULER_RETRY_BACKOFF_MULTIPLIER` | No | `2` | Exponential multiplier between retries |

### Scheduler operation

Scheduler starts with the API process (`src/index.ts -> startSchedulers()`) when `SCHEDULER_ENABLED=true`.

- **Schedule mode per job:** use `*_INTERVAL_MS > 0` for fixed-interval, or `*_INTERVAL_MS=0` for cron.
- **Jobs:** `daily-sync` (profile sync) and `briefing-prewarm` (cache warming).
- **Retry/backoff:** bounded attempts with exponential backoff and structured logs (`status=attempt|failed|retrying|success|exhausted`).
- **Idempotency guard:** if same job is still running, next trigger is skipped (`reason=already_running`).
- **Manual endpoints unaffected:** `/profile/sync` and `/briefing` continue independent/manual execution.
- **Queue retention note:** pg-boss retention/archive options are not currently exposed as env vars in this repository; queue boot uses `src/jobs/queue.ts` defaults.

## Observability

| Variable | Required | Default | Description |
|---|---|---|---|
| `SENTRY_DSN` | No | _(empty)_ | Sentry project DSN for error tracking (opt-in, zero overhead when empty) |
| `SENTRY_ENVIRONMENT` | No | `NODE_ENV` | Sentry environment tag |
| `SENTRY_RELEASE` | No | _(empty)_ | Sentry release version for source map correlation |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | No | _(empty)_ | OTLP HTTP endpoint. Enables tracing when set. |
| `OTEL_SERVICE_NAME` | No | `newsintel-api` | Service name tag emitted in traces |
| `OTEL_TRACES_SAMPLER` | No | `parentbased_traceidratio` | OpenTelemetry sampling strategy |
| `OTEL_TRACES_SAMPLER_ARG` | No | `1.0` | Sample ratio (1.0 = 100%) |
| `LOG_LEVEL` | No | `info` | Pino log level (`fatal`, `error`, `warn`, `info`, `debug`, `trace`) |
