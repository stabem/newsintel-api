# Architecture Guide (Contributor Onboarding)

This doc is a practical map of how NewsIntel API works today, so you can quickly navigate the codebase and ship safe changes.

## 1) System overview

NewsIntel API is a Fastify + TypeScript service with a few core responsibilities:

- authenticate requests (global key or workspace key)
- fetch and normalize news from providers (RSS, GDELT, Guardian)
- generate personalized briefings with quality/diversity gates
- sync user profile signals (manual, X browser-style, X API graph)
- run async/background jobs (pg-boss workers + scheduler)
- expose operational/metrics endpoints

### Runtime components

- **HTTP app/bootstrap:** `src/app.ts`, `src/index.ts`
- **Config/env parsing:** `src/config.ts`
- **Routes:** `src/routes/*`
- **Core services:**
  - briefing: `src/services/briefingEngine.ts`
  - profile sync: `src/services/profileProvider.ts`
  - providers: `src/services/newsProviders.ts`
  - X graph adapter: `src/services/xGraphAdapter.ts`
- **Infra libs:**
  - auth/user scope: `src/lib/auth.ts`, `src/lib/userKey.ts`
  - DB/Redis/cache: `src/lib/db.ts`, `src/lib/cache.ts`
  - metrics: `src/lib/metrics.ts`
  - queue job tracking: `src/lib/profileSyncJobs.ts`
- **Background:**
  - queue enqueue: `src/jobs/queue.ts`
  - queue workers: `src/jobs/workers.ts`
  - scheduler: `src/jobs/scheduler.ts`

Data persistence is PostgreSQL; briefing cache is Redis.

---

## 2) Request flow (auth -> routes -> services)

Typical request path:

1. **Fastify route receives request** in `src/routes/*`
2. **`bearerAuth` pre-handler** validates token in `Authorization: Bearer <key>` (`src/lib/auth.ts`)
3. Workspace scope is derived from `x-workspace-id` (or `DEFAULT_WORKSPACE_ID`) and user scope from token + workspace (`src/lib/userKey.ts`)
4. Route calls a service (briefing/profile/news/etc.)
5. Service reads/writes DB and cache as best-effort where appropriate
6. Route returns a stable envelope (`success`, `status`, metadata)

Important detail: auth accepts either
- global key from `API_KEYS`, or
- workspace-specific key from `WORKSPACE_API_KEYS`.

---

## 3) Sync pipeline (oauth -> adapter -> profile)

There are 3 sync modes in `POST /profile/sync` (`src/routes/profile.ts`):

- `manual`: infer profile from optional `free_text`
- `x-browser`: infer from `free_text` or best-effort Nitter RSS timeline (`x_username`)
- `x-api`: ingest actual following graph via adapter

### OAuth entry points (for X API mode)

- `POST /oauth/x/start` and `GET /oauth/x/callback` in `src/routes/oauth.ts`
- state + PKCE flow is used; tokens are encrypted at rest via `TOKEN_ENCRYPTION_SECRET`

### x-api execution path

1. Route validates mode
2. `syncProfile(...)` in `src/services/profileProvider.ts`
3. For `x-api`, it calls `XApiGraphAdapter` (`src/services/xGraphAdapter.ts`) to page through following
4. Normalization infers topics/country/languages/bias from follows
5. Profile upsert in `user_profiles`
6. Signal writes in `user_profile_signals`
7. Snapshot/count/diff persistence in `x_social_graph_sync_runs` (+ baseline table)

### Async behavior

After inline profile normalization, route tries to enqueue `profile.sync` job via pg-boss.
If queue is unavailable, response is degraded but still accepted (`note: queue_unavailable`).

---

## 4) Briefing pipeline (search -> gates -> cache)

Main entry: `GET /briefing` and `GET /briefing/agent` (`src/routes/briefing.ts`), backed by `generateBriefing(...)`.

### Pipeline stages

1. **Parse filters** (`country/topics/bias/since_hours/limit/lang`)
2. **Cache lookup** in Redis (disabled when remote fetch is disabled)
3. **Fetch batch** from providers (`src/services/newsProviders.ts`):
   - RSS registry (`src/config/sources.json`)
   - GDELT API
   - Guardian API (when key configured)
   - deterministic mock fallback when `NEWSINTEL_DISABLE_REMOTE_FETCH=true`
4. **Persist raw items** best-effort (`src/lib/newsStore.ts`)
5. **Apply basic filters + dedup + section classification**
6. **Apply feedback boost** from `briefing_feedback`
7. **Apply gates** (`applyBriefingGates`):
   - source quality threshold (`BRIEFING_SOURCE_MIN_RELIABILITY`)
   - bias diversity targets (`BRIEFING_BIAS_TARGETS`)
   - strict failure mode (`BRIEFING_BIAS_STRICT=true` => explicit degraded contract)
8. **Build sections** (`breaking`, `local`, `world`, `topics`)
9. Optional digest markdown + agent contract output
10. **Cache set** and metric updates

---

## 5) Background jobs and scheduler

### Queue workers

- queue name: `profile.sync`
- enqueue: `src/jobs/queue.ts`
- worker: `src/jobs/workers.ts`

Worker updates sync job status (`running/completed/failed`) and increments failure metrics on errors.

### Scheduler

`startSchedulers()` runs at API startup (`src/index.ts`) when `SCHEDULER_ENABLED=true`.

Current scheduled jobs:

- `daily-sync`: runs `syncProfile(...)` with configured user and free text
- `briefing-prewarm`: runs `generateBriefing(...)` to warm cache

Scheduler supports cron or interval mode, has retry/backoff knobs, and uses single-flight lock per job name to prevent concurrent duplicate runs.

---

## 6) Observability and metrics

### Health and readiness

- `GET /healthz`: liveness
- `GET /readyz`: strict readiness for db/redis/queue (or skipped in degraded test mode)

### Ops status

- `GET /ops/status` requires bearer auth + `x-ops-admin-key`
- returns db/redis/queue state + provider metrics

### Prometheus metrics

- `GET /metrics` (open endpoint; secure via network/ingress)
- Key metrics in `src/lib/metrics.ts`:
  - `briefing_generated_total`
  - `briefing_latency_seconds`
  - `sync_failures_total`
  - `sync_duration_seconds`
  - `briefing_cache_requests_total`
  - `briefing_cache_hit_ratio`

Workspace label cardinality is bounded in-process (`__overflow` after threshold).

---

## 7) Main env knobs (what contributors tune first)

### Auth/scope

- `API_KEYS`
- `WORKSPACE_API_KEYS`
- `DEFAULT_WORKSPACE_ID`

### Infra

- `DATABASE_URL`
- `REDIS_URL`

### Briefing behavior

- `NEWSINTEL_DISABLE_REMOTE_FETCH`
- `NEWS_BRIEFING_SIZE`
- `BRIEFING_CACHE_TTL_SEC`
- `BRIEFING_SOURCE_MIN_RELIABILITY`
- `BRIEFING_BIAS_TARGETS`
- `BRIEFING_BIAS_STRICT`

### Providers and OAuth

- `GUARDIAN_API_KEY`
- `NITTER_BASE_URLS`
- `TOKEN_ENCRYPTION_SECRET`
- `X_OAUTH_*`
- `X_FOLLOWING_*`

### Scheduler/retries

- `SCHEDULER_ENABLED`
- `SCHEDULER_SYNC_DAILY_*`
- `SCHEDULER_BRIEFING_PREWARM_*`
- `SCHEDULER_RETRY_*`

### Ops/admin

- `OPS_ADMIN_KEY`

---

## 8) Common failure modes (and expected behavior)

1. **Missing/invalid API key**
   - protected endpoints return `401 unauthorized`

2. **DB unavailable**
   - profile/news persistence and feedback writes can degrade
   - feedback endpoint returns `202 accepted=false` with `db_unavailable`

3. **Redis unavailable**
   - briefing still works; cache hit rate drops and cache operations fallback

4. **Queue unavailable (pg-boss)**
   - sync request still accepted with degraded note (`queue_unavailable`)
   - `/readyz` strict mode may report not ready

5. **Provider outages/rate limits**
   - provider-level failures are tracked in ops provider metrics
   - remote fetch disabled mode provides deterministic mock items

6. **Strict bias diversity not met**
   - briefing returns degraded status with deterministic gate diagnostics (`meta.note`, `meta.stale_reason`)

7. **OAuth misconfiguration**
   - start/callback flow fails if client credentials/redirect/token endpoint are wrong
   - token encryption secret is mandatory in non-test env

---

## Contributor tips

- Start from route + service pair for your change (e.g. `routes/briefing.ts` + `services/briefingEngine.ts`).
- Keep degraded-mode behavior explicit and deterministic (tests rely on it).
- For API changes: update OpenAPI route (`/openapi.json`) docs/contracts and README/docs in same PR.
- Before opening PR, run:

```bash
npm run typecheck
npm test
npm run build
```
