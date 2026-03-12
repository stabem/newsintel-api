```
 _   _                 ___       _       _      _    ____ ___
| \ | | _____      _____|_ _|_ __ | |_ ___| |    / \  |  _ \_ _|
|  \| |/ _ \ \ /\ / / __|| || '_ \| __/ _ \ |   / _ \ | |_) | |
| |\  |  __/\ V  V /\__ \| || | | | ||  __/ |  / ___ \|  __/| |
|_| \_|\___| \_/\_/ |___/___|_| |_|\__\___|_| /_/   \_\_|  |___|
```

[![CI](https://github.com/stabem/newsintel-api/actions/workflows/ci.yml/badge.svg)](https://github.com/stabem/newsintel-api/actions/workflows/ci.yml)
[![License: ISC](https://img.shields.io/badge/license-ISC-blue.svg)](./LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Node](https://img.shields.io/badge/node-%3E%3D22-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Docker](https://img.shields.io/badge/Docker-ready-2496ED?logo=docker&logoColor=white)](./Dockerfile)
[![MCP](https://img.shields.io/badge/MCP-compatible-6f42c1)](./integrations/newsintel-mcp/)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](./CONTRIBUTING.md)
[![code style: biome](https://img.shields.io/badge/code_style-biome-60a5fa.svg)](https://biomejs.dev/)

# NewsIntel API

Personalized, multi-workspace news intelligence API built with Fastify, TypeScript, PostgreSQL, Redis, and pg-boss.

It aggregates news from RSS/GDELT/Guardian, normalizes and filters results, generates briefing payloads (including agent-friendly digest output), and supports lightweight profile sync and feedback-driven ranking.

## Features at a Glance

| Feature | Description |
|---|---|
| Multi-workspace auth | API key isolation per workspace with dynamic key provisioning |
| News aggregation | RSS (100+ sources), GDELT, Guardian API |
| Personalized briefings | Topic/country/bias/language filters with relevance ranking |
| Agent-friendly output | `/briefing/agent` for LLM/AI agent consumption |
| Profile sync | Manual, X-browser, X-API modes with async queue |
| Feedback loop | Like/skip/save/irrelevant signals influence ranking |
| Prometheus metrics | 6 SLO metrics with bounded cardinality |
| Sentry error tracking | Opt-in via `SENTRY_DSN` with PII scrubbing |
| MCP server | AI agent integration via Model Context Protocol |
| Self-serve portal | X OAuth onboarding with dark-mode dashboard |

## Core Features

- Multi-workspace API key auth (`Authorization: Bearer ...` + optional `x-workspace-id`)
- Personalized briefings with topic/country/bias/language filters
- Agent-oriented output via `/briefing/agent` or `for_agent=1`
- News aggregation from:
  - Configured RSS sources (`src/config/sources.json`)
  - GDELT API
  - Guardian API (optional API key)
- UTF-8/mojibake normalization for heterogeneous source text (titles/snippets), preserving already-correct content
- Profile sync workflows (`manual`, `x-browser`, `x-api`) with async queue jobs
- Feedback loop (`/briefing/feedback`) to influence ranking over time
- Operational visibility endpoint (`/ops/status`) for DB/Redis/queue/provider health
- Prometheus-compatible observability baseline at `GET /metrics` for briefing/sync SLOs
- Graceful degradation when DB/Redis/remote providers are unavailable

## Architecture Summary

> For the full architecture overview, see [`docs/architecture.md`](./docs/architecture.md).
> For observability (metrics, logging, error tracking), see [`docs/observability.md`](./docs/observability.md).

Runtime components:

- API server: Fastify app in `src/app.ts`
- Routes: `src/routes/*` (`/briefing`, `/news/search`, `/profile`, `/ops/status`, etc.)
- News providers: RSS + GDELT + Guardian in `src/services/newsProviders.ts`
- Briefing engine: ranking, filtering, caching, digest formatting in `src/services/briefingEngine.ts`
- Persistence:
  - PostgreSQL for profiles, news items, feedback, job tracking
  - Redis for briefing cache
- Queue + workers:
  - pg-boss queue (`profile.sync`) in `src/jobs/queue.ts`
  - worker processor in `src/jobs/workers.ts`
- Scheduler (`src/jobs/scheduler.ts`):
  - Daily profile sync job (cron or interval mode via env)
  - Briefing prewarm job (cron or interval mode via env)
  - Retry/backoff policy with bounded attempts and explicit attempt/failure/success logs
  - In-memory single-flight guard to avoid duplicate concurrent execution of the same job

Data model migrations are in `migrations/*.sql` and applied with `npm run migrate:up`.

## Prerequisites

- Node.js 22+ (Node 22 used in Docker image)
- npm 10+
- PostgreSQL 16+
- Redis 7+

Optional:

- Guardian Open Platform API key (`GUARDIAN_API_KEY`)

## Quickstart (5 minutes)

```bash
# 1. Clone and configure
git clone https://github.com/stabem/newsintel-api.git
cd newsintel-api
cp .env.example .env

# 2. Start everything (API + Postgres + Redis)
docker compose up --build -d

# 3. Verify it works
curl -sS http://localhost:8090/healthz | head -1
# → {"success":true,...}
```

Services started:
- **API:** `http://localhost:8090`
- **Postgres:** `localhost:5436`
- **Redis:** `localhost:6386`

> Migrations are optional for the smoke flow. For full DB features: `npm ci && npm run migrate:up`.

### Smoke checks (happy path)

1) Health check

```bash
curl -sS http://localhost:8090/healthz
# expected: {"success":true,"data":{"status":"ok","service":"newsintel-api",...}}
```

2) Authenticated briefing check

```bash
curl -sS "http://localhost:8090/briefing?format=digest&limit=6" \
  -H "Authorization: Bearer dev-newsintel-key"
# expected: JSON com success=true, status="ok" e sections.world com itens
```

Optional helper (runs both checks):

```bash
./scripts/smoke-local.sh
```

### Local dev (without Docker for API)

```bash
npm ci
cp .env.example .env
docker compose up -d postgres redis
npm run migrate:up
npm run dev
```

## Web Portal (X-style dark UI)

Portal endpoints:

- `GET /portal` (HTML)
- `GET /portal.js` (client script)

### Portal v2 dashboard (issue #37)

The portal keeps the same self-serve onboarding flow and now includes a real dashboard experience:

1. **Connect with X** (public self-serve, no bearer bootstrap)
2. Authorize on X
3. Receive API key on callback success page (**shown once**)
4. Open **Dashboard** and load cards from `/briefing` (fallback to `/news/search`)

What changed in v2:
- Dark modern shell with functional left menu: **Connect**, **Dashboard**, **API Key**, **Settings**
- Header with quick service status (`/healthz`) and manual **Refresh**
- Data-weighted, treemap-like card grid sorted by `focus_score` (highest first)
- Portal polish (issue #42): stronger **hero / medium / small** hierarchy, cleaner metadata, premium spacing/contrast, and smoother hover/focus states
- Micro-polish (issue #43): clearer English CTAs (connect/refresh/copy), actionable empty/loading/error guidance, and subtle motion polish with keyboard-friendly focus behavior
- Supports `image_url`/`thumbnail_url` when present, with graceful visual fallback when absent
- Responsive behavior for desktop/tablet/mobile
- Local API key cache flow remains intact (`newsintel_api_key` in browser localStorage)

Security notes:

- OAuth `state` is anti-CSRF, TTL-bound, and single-use (replay blocked)
- Callback failures return safe generic errors (no token/key leakage)
- Plaintext dynamic key is never stored in DB and is only visible in callback success HTML
- Self-serve endpoints have route-level rate limits

## Environment Variables

Based on `.env.example`:

| Variable | Required | Default | Description |
|---|---|---|---|
| `PORT` | No | `8090` | HTTP server port |
| `HOST` | No | `0.0.0.0` | HTTP bind host |
| `API_KEYS` | Yes | `dev-newsintel-key` | Comma-separated global API keys (required in non-test env) |
| `WORKSPACE_API_KEYS` | No | _(empty)_ | Per-workspace keys in format `workspace:key1|key2,workspace2:key3` |
| `DEFAULT_WORKSPACE_ID` | No | `default` | Workspace used when `x-workspace-id` header is absent |
| `NEWS_BRIEFING_SIZE` | No | `15` | Default briefing item limit |
| `BRIEFING_CACHE_TTL_SEC` | No | `3600` | Redis cache TTL for briefing payloads |
| `BRIEFING_SOURCE_MIN_RELIABILITY` | No | `0.7` | Source-quality gate threshold for briefing items (`reliability_score >= threshold`) |
| `BRIEFING_BIAS_TARGETS` | No | `left,center,right` | Target bias labels required by diversity gate |
| `BRIEFING_BIAS_STRICT` | No | `false` | If `true`, briefing returns degraded payload with explicit note when diversity targets are unmet |
| `RATE_LIMIT_MAX` | No | `120` | Max requests in rate-limit window |
| `RATE_LIMIT_WINDOW_SEC` | No | `60` | Rate-limit window in seconds |
| `DATABASE_URL` | Yes (for persistence/queue) | _(empty)_ | PostgreSQL connection string |
| `REDIS_URL` | Yes (for caching) | _(empty)_ | Redis connection string |
| `GUARDIAN_API_KEY` | No | _(empty)_ | Enables Guardian provider when set |
| `NITTER_BASE_URLS` | No | `https://nitter.net,https://nitter.poast.org` | Nitter mirrors for `x-browser` profile sync |
| `NEWSINTEL_DISABLE_REMOTE_FETCH` | No | `true` | If `true`, uses deterministic mock/news fallback and bypasses remote fetch |
| `OPS_ADMIN_KEY` | Yes (for `/ops/status`) | `dev-ops-admin-key` | Dedicated admin secret required by `x-ops-admin-key` header for `/ops/status` |
| `TOKEN_ENCRYPTION_SECRET` | Yes (non-test) | `dev-token-encryption-secret-change-me` | Secret used to derive AES-256-GCM key for encrypting OAuth tokens at rest |
| `X_OAUTH_CLIENT_ID` | Yes (for OAuth flow) | `dev-x-client-id` | X.com OAuth2 client id |
| `X_OAUTH_CLIENT_SECRET` | Optional | _(empty)_ | X.com OAuth2 client secret (if confidential client) |
| `X_OAUTH_REDIRECT_URI` | Recommended | _(empty)_ | Default callback URI when not provided in `/oauth/x/start` body |
| `X_OAUTH_AUTHORIZE_URL` | No | `https://x.com/i/oauth2/authorize` | Authorization endpoint |
| `X_OAUTH_TOKEN_URL` | No | `https://api.x.com/2/oauth2/token` | Token endpoint |
| `X_OAUTH_SCOPES` | No | `tweet.read users.read follows.read offline.access` | Space-separated OAuth scopes (include `follows.read` for `/2/users/me/following`) |
| `X_OAUTH_STATE_TTL_SEC` | No | `600` | Pending OAuth state TTL (anti-CSRF window) |
| `X_FOLLOWING_PAGE_SIZE` | No | `100` | Max follows fetched per X API page during `x-api` sync |
| `X_FOLLOWING_MAX_PAGES` | No | `5` | Max pages to fetch per `x-api` sync run |
| `X_FOLLOWING_MAX_USERS` | No | `500` | Hard cap for follows consumed in one `x-api` sync run |
| `SCHEDULER_ENABLED` | No | `true` | Enables background scheduler jobs on API startup |
| `SCHEDULER_SYNC_DAILY_CRON` | No | `0 7 * * *` | Cron expression for daily profile sync job |
| `SCHEDULER_SYNC_DAILY_INTERVAL_MS` | No | `0` | If `> 0`, uses interval mode for daily sync instead of cron |
| `SCHEDULER_SYNC_DAILY_USER_KEY` | No | `u_system_daily` | User key used by scheduler daily sync execution |
| `SCHEDULER_SYNC_DAILY_FREE_TEXT` | No | `ai,macro,crypto,markets` | `free_text` seed sent to scheduler daily sync |
| `SCHEDULER_BRIEFING_PREWARM_CRON` | No | `30 7 * * *` | Cron expression for briefing prewarm job |
| `SCHEDULER_BRIEFING_PREWARM_INTERVAL_MS` | No | `0` | If `> 0`, uses interval mode for briefing prewarm instead of cron |
| `SCHEDULER_BRIEFING_PREWARM_WORKSPACE_ID` | No | `default` | Workspace used for scheduler briefing prewarm |
| `SCHEDULER_BRIEFING_PREWARM_USER_KEY` | No | `u_system_daily` | User key used for scheduler briefing prewarm |
| `SCHEDULER_BRIEFING_PREWARM_TOPICS` | No | `ai,macro,crypto,markets` | Topics sent to briefing prewarm request |
| `SCHEDULER_RETRY_MAX_ATTEMPTS` | No | `3` | Max attempts for each scheduler job execution |
| `SCHEDULER_RETRY_INITIAL_BACKOFF_MS` | No | `500` | First retry backoff delay in milliseconds |
| `SCHEDULER_RETRY_MAX_BACKOFF_MS` | No | `10000` | Upper cap for retry backoff delay |
| `SCHEDULER_RETRY_BACKOFF_MULTIPLIER` | No | `2` | Exponential multiplier applied between retry attempts |
| `SENTRY_DSN` | No | _(empty)_ | Sentry project DSN for error tracking (opt-in, zero overhead when empty) |
| `SENTRY_ENVIRONMENT` | No | `NODE_ENV` | Sentry environment tag |
| `SENTRY_RELEASE` | No | _(empty)_ | Sentry release version for source map correlation |

## Run Scripts

From `package.json`:

| Command | Purpose |
|---|---|
| `npm run dev` | Start API in dev mode with `tsx` |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run compiled API from `dist/index.js` |
| `npm test` | Run Node test suite (`src/**/*.test.ts`) |
| `npm run lint` | Run Biome linter on `src/` |
| `npm run lint:fix` | Auto-fix lint and format issues |
| `npm run migrate:up` | Apply SQL migrations from `migrations/` |
| `npm run migrate:status` | Print applied migrations |

## Scheduler Operation

Scheduler starts with the API process (`src/index.ts -> startSchedulers()`) when `SCHEDULER_ENABLED=true`.

- **Schedule mode per job:**
  - Use `*_INTERVAL_MS > 0` for fixed-interval execution.
  - Keep `*_INTERVAL_MS=0` to use cron expression (`*_CRON`).
- **Jobs:**
  - `daily-sync`: runs profile sync using existing `syncProfile(...)` flow.
  - `briefing-prewarm`: runs `generateBriefing(...)` with configured workspace/user/topics to warm caches.
- **Retry/backoff:** bounded attempts with exponential backoff and clear logs:
  - `status=attempt`, `status=failed`, `status=retrying`, `status=success`, `status=exhausted`.
- **Idempotency guard:** if same job is still running, next trigger is skipped with `reason=already_running`.
- **Manual endpoints unaffected:** `/profile/sync` and `/briefing` continue independent/manual execution.

## API Endpoints Overview

Public:

- `GET /healthz` - liveness check (process is up)
- `GET /readyz` - readiness check (DB/Redis/queue). Returns `200` when ready (`mode: strict`) or deterministic degraded test mode (`mode: degraded_test`), and `503` when not ready in strict mode.
- `GET /openapi.json` - OpenAPI 3.0.3 schema
- `GET /metrics` - Prometheus text exposition for observability metrics (open endpoint; protect at network/ingress level)

Authenticated (Bearer token required):

- `POST /keys` - provision a new dynamic API key for current `workspace + user_key` scope. Response includes plaintext `key` **only in this creation response**.
- `GET /keys` - list key metadata for current `workspace + user_key` scope (never returns plaintext/secret/hash).
- `POST /keys/:id/revoke` - revoke one dynamic API key within current workspace scope.
- `GET /profile` - current normalized profile
- `POST /profile/sync` - sync profile and enqueue async refresh job (`mode`: `manual`, `x-browser`, or `x-api`); accepts `topics: string[]` for explicit no-cost personalization seeds
- `GET /profile/sync` - list recent profile sync jobs
- `GET /profile/sync/:syncJobId` - fetch one sync job status
- `POST /hooks/trigger-sync` - trigger on-demand async sync (`mode` required; optional `force` and `reason` de 1 a 500 chars) returning `202 Accepted`

`/profile` now keeps backward-compatible fields (`country_code`, `topics`, `languages`, `bias_spectrum`) and also exposes `profile.normalized` with:
- `country`
- `topics[]`
- `languages[]`
- `biasSpectrum`

`POST /profile/sync` includes `execution` metadata (`status`, timestamps when sync runs inline, provider, following_count) and X graph sync runs persist snapshot/counts/diff baseline in DB (`x_social_graph_sync_runs`, `x_social_graph_sync_baseline`).
- `GET /sources` - list source registry used by providers. Response contract: `{ success: true, count: number, sources: Source[] }` where each source includes at least `id`, `name`, `bias_label`, `reliability_score`, `enabled`, `tags`.
- `GET /news/search` - search/aggregate news
- `GET /briefing` - main briefing endpoint
- `GET /briefing/agent` - agent-optimized digest/contract response
- `POST /briefing/feedback` - store interaction feedback signal (`item_id` non-empty + `signal` in `like|skip|save|irrelevant`). Returns `200 { success: true, accepted: true }` when persisted, or `202 { success: true, accepted: false, note: "db_unavailable" }` in degraded mode.
- `GET /ops/status` - DB/Redis/queue/provider operational status (requires bearer token + `x-ops-admin-key`)

### Dashboard card fields (`/news/search`, `/briefing`, `/briefing/agent`)

Each returned news item now includes:
- `image_url`: explicit image URL when available, otherwise explicit `null` fallback
- `thumbnail_url`: alias of `image_url` for UI components that expect thumbnail naming
- `focus_score`: normalized numeric score (`0..1`) intended for card sizing/priority

Image enrichment now tries common source metadata (`media:content`, `enclosure`, `media_thumbnail`, `og:image`, plus provider-native image fields). Coverage still varies by source quality/metadata completeness, so `image_url` may legitimately stay `null`.

`focus_score` is derived deterministically from existing signals:
- relevance (`relevance_score`, normalized)
- recency (`published_at` decay)
- source reliability (`reliability_score`)

Briefing gates (applied to both `/briefing` and `/briefing/agent`):
- **Source quality gate:** removes items with `reliability_score < BRIEFING_SOURCE_MIN_RELIABILITY` (default `0.7`).
- **Bias diversity gate:** tries to guarantee at least one item for each configured target label (`left/center/right`) whenever available.
- **Strict diversity mode:** when `BRIEFING_BIAS_STRICT=true` and targets are missing, response stays backward-compatible (`200` + normal envelope) but becomes explicit degraded contract:
  - `status: "degraded"`
  - `meta.stale_reason: "bias_diversity_unmet_strict"`
  - `meta.note: "strict_bias_diversity_failed:<missing_labels>"`
  - `meta.gates.*` with deterministic diagnostics (`removed_count`, `missing_labels`, `strict_mode`, `passed`).
- `POST /oauth/x/start` - inicia OAuth2 PKCE público/self-serve (gera `state` + `code_verifier/challenge` + URL de autorização, sem bearer)
- `GET /oauth/x/callback` - valida `state`, troca `code`, resolve identidade estável na X, provisiona 1 key ativa por identidade e renderiza página de sucesso com key em plaintext (1x)

Common headers:

- `Authorization: Bearer <api_key>`
- `x-workspace-id: <workspace>` (optional, falls back to `DEFAULT_WORKSPACE_ID`)

Additional header for ops endpoint:

- `x-ops-admin-key: <ops_admin_secret>` (required on `GET /ops/status`)

Trigger sync example:

```bash
curl -X POST http://localhost:8090/hooks/trigger-sync \
  -H "Authorization: Bearer <api_key>" \
  -H "Content-Type: application/json" \
  -d '{"mode":"manual","force":true,"reason":"manual refresh"}'
```

Useful query parameters:

- `/briefing`, `/news/search`: `country`, `topics`, `bias`, `since_hours`, `limit`, `lang`
- `/briefing`: `format=digest`, `for_agent=1`

Current limit bounds (runtime behavior):

- `/news/search?limit=` -> min `5`, max `50`
- `/briefing?limit=` and `/briefing/agent?limit=` -> min `5`, max `30`

Profile sync job scope behavior:

- `POST /profile/sync` returns `400 invalid_mode` when `mode` is not `manual`, `x-browser`, or `x-api`.
- `GET /profile/sync/:syncJobId` returns `403 forbidden_job_scope` when the job belongs to a different derived user/workspace scope.
- Returns `404 sync_job_not_found` for unknown IDs.
- `POST /hooks/trigger-sync` validates payload schema and returns `202` contract:
  - request body: `{ "mode": "manual"|"x-browser"|"x-api", "force"?: boolean, "reason"?: string }`
  - response body: `{ "success": true, "accepted": true, "workspace_id": "...", "sync_job_id": "...", "job_id": "..."|null, "status": "queued" }`

## Observability Baseline (SLO/metrics)

`GET /metrics` exposes Prometheus text format (`text/plain; version=0.0.4`).

Implemented baseline metrics:

- `briefing_generated_total{workspace,status}` (counter)
- `briefing_latency_seconds{workspace,status}` (histogram)
- `sync_failures_total{workspace,mode,stage}` (counter)
- `sync_duration_seconds{workspace,mode,status}` (histogram)
- `briefing_cache_requests_total{workspace,result}` (counter)
- `briefing_cache_hit_ratio{workspace}` (gauge)

Notes:
- Endpoint is intentionally **not auth-protected** to keep Prometheus scraping simple.
- Recommended protection is at infrastructure level (private network, ingress allowlist, service mesh policy).
- Labels are low-cardinality (`workspace`, `status`, `mode`, `stage`, `result`) to avoid cardinality explosion.
- `workspace` label cardinality is bounded in-process (up to 100 distinct values per runtime); extra values are collapsed into `workspace="__overflow"`.

Scrape example:

```yaml
scrape_configs:
  - job_name: newsintel-api
    static_configs:
      - targets: ['newsintel-api:8090']
    metrics_path: /metrics
```

Starter alerts (examples):

```yaml
groups:
  - name: newsintel-observability
    rules:
      - alert: NewsintelHighSyncFailureRate
        expr: rate(sync_failures_total[5m]) > 0.05
        for: 10m
        labels:
          severity: warning
        annotations:
          summary: "sync failure rate above baseline"

      - alert: NewsintelBriefingP95High
        expr: histogram_quantile(0.95, sum by (le) (rate(briefing_latency_seconds_bucket[5m]))) > 2
        for: 10m
        labels:
          severity: warning
        annotations:
          summary: "briefing p95 latency > 2s"
```

## Docker Usage

### Run Full Stack

```bash
docker compose up --build
```

Services:

- API: `http://localhost:8090`
- Postgres: `localhost:5436` (container `5432`)
- Redis: `localhost:6386` (container `6379`)

### Apply Migrations in Compose

```bash
docker compose exec newsintel-api npm run migrate:up
```

### Build/Run Image Manually

```bash
docker build -t newsintel-api .
docker run --rm -p 8090:8090 --env-file .env newsintel-api
```

### Container Hardening Baseline

The runtime image runs as a non-root user (`node`) by default.

Practical baseline for deployment:

- Keep `NODE_ENV=production` and avoid mounting the source tree as writable in production.
- Run with a read-only root filesystem when possible and mount only required writable paths.
- Drop Linux capabilities and set `no-new-privileges`.
- Keep secrets in environment/secret managers, never hardcoded in image layers.

Example hardened run:

```bash
docker run --rm -p 8090:8090 \
  --env-file .env \
  --read-only \
  --tmpfs /tmp:rw,noexec,nosuid,size=64m \
  --cap-drop ALL \
  --security-opt no-new-privileges:true \
  newsintel-api
```

## Testing, Linting, and Build

```bash
npm run typecheck
npm test
npm run build
```

### OpenAPI contract snapshot

- Contract check runs in CI via `npm run test:openapi-snapshot` (and also inside `npm test`).
- If `/openapi.json` changed intentionally, update the snapshot and commit it:

```bash
npm run test:openapi-snapshot:update
```

## Versioning and Releases

This project follows Semantic Versioning with a documented release checklist:
- Versioning + compatibility policy: [`docs/RELEASE_POLICY.md`](./docs/RELEASE_POLICY.md)
- Release notes history: [`CHANGELOG.md`](./CHANGELOG.md)

Before tagging a release, ensure changelog entries are categorized (`Added/Changed/Fixed/...`) and include `Upgrade Notes` when there are breaking changes. Then run the mandatory validation gates:

```bash
npm run typecheck
npm test
npm run build
```

Linting:

```bash
npm run lint
```

## VPS + Tunnel runbook

Deploy operacional para VPS com Cloudflare Tunnel e domínio customizado:
- [`docs/RUNBOOK_VPS_TUNNEL.md`](./docs/RUNBOOK_VPS_TUNNEL.md)

## Troubleshooting

- `401 unauthorized` on protected endpoints:
  - Verify `Authorization: Bearer <key>` is present.
  - Valid keys can be: `API_KEYS` (global), `WORKSPACE_API_KEYS` for the selected `x-workspace-id`, or active dynamic keys provisioned via `POST /keys`.
  - If using `x-workspace-id`, ensure the key scope matches the workspace.
- `403` on `GET /ops/status`:
  - Ensure `OPS_ADMIN_KEY` is configured in server env.
  - Send `x-ops-admin-key` header matching `OPS_ADMIN_KEY`.
- `DATABASE_URL is not configured` / persistence disabled:
  - Set `DATABASE_URL` and run `npm run migrate:up`.
- `REDIS_URL is not configured` / cache unavailable:
  - Set `REDIS_URL`; API still works with best-effort cache fallback.
- No external news fetched in local/test runs:
  - Check `NEWSINTEL_DISABLE_REMOTE_FETCH` (tests intentionally force this to `true`).
- Queue appears inactive:
  - Ensure Postgres is reachable; queue uses pg-boss on PostgreSQL.
- Guardian results missing:
  - Set `GUARDIAN_API_KEY`.

## Contributing

Start with [`CONTRIBUTING.md`](./CONTRIBUTING.md) for the full first-contribution playbook:
- fast local setup
- test-location matrix + subset commands
- issue triage/labels/priority flow
- PR checklist aligned with CI gates
- short walkthrough for `good first issue`

Also read:
- [`docs/architecture.md`](./docs/architecture.md)
- [`docs/observability.md`](./docs/observability.md)
- [`docs/RELEASE_POLICY.md`](./docs/RELEASE_POLICY.md)
- [`CHANGELOG.md`](./CHANGELOG.md)
- [`CODE_OF_CONDUCT.md`](./CODE_OF_CONDUCT.md)
- [`SECURITY.md`](./SECURITY.md)
- [`docs/OPEN_SOURCE_ROADMAP.md`](./docs/OPEN_SOURCE_ROADMAP.md)

Quick flow:
1. Fork and create a feature branch.
2. Keep changes scoped and include/update tests when behavior changes.
3. Run CI-equivalent checks locally:

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

4. Ensure migrations are added for schema changes.
5. For every new/changed endpoint, include E2E coverage and keep docs in sync in the same PR.
6. Open a PR with a clear summary, API impact, and validation evidence.

## Roadmap / Known Limitations

- Source registry is currently file-based (`src/config/sources.json`) rather than fully DB-managed.
- `news_items` persistence is write-through/best-effort and not yet optimized for bulk inserts.
- API pagination and richer query semantics are limited in current routes.

## MCP Integration (Open Source)

For AI-agent integrations, this repo now ships a standalone MCP package:

- `integrations/newsintel-mcp`

It is documented as an open-source integration module, including:
- architecture and stateless model
- setup and runtime config
- tool contracts (`sync_profile`, `get_profile`, `get_news_briefing`)
- example payloads
- security and error-handling guidance

See:
- `integrations/newsintel-mcp/README.md`

