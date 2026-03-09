# Code Quality & Production Readiness Audit

Date: 2026-03-09  
Repository: `newsintel-api`

## Executive Summary
The service has a clear modular layout (routes/services/lib/jobs), passes its current test suite, and builds successfully, which is a strong baseline. However, it is **not yet production-ready** due to security and operability gaps: auth can be bypassed when `NEWSINTEL_DISABLE_REMOTE_FETCH=true`, many critical failures are swallowed as successful responses, and observability is too shallow for incident response.

Primary recommendation: block release until auth behavior and failure semantics are fixed, then harden runtime operations (health/readiness, shutdown, metrics, and deployment security).

## What’s Working Well
- Clean module separation (`src/routes`, `src/services`, `src/lib`, `src/jobs`) with low structural complexity for a small service.
- Fastify is used consistently with a shared app factory and route registration ([src/app.ts](../src/app.ts)).
- Basic platform concerns exist: rate limiting, Redis cache, Postgres persistence, queue worker, and cron scheduler.
- Migration scripts are present and idempotent ([scripts/migrate.ts](../scripts/migrate.ts), [migrations/](../migrations)).
- Containerization is present with multi-stage Docker build ([Dockerfile](../Dockerfile)).
- Baseline API tests currently pass (12/12) and `npm run build` succeeds (validated during this audit).

## Key Risks/Gaps
- **Critical security risk**: auth bypass in test/degraded mode logic can authorize any bearer token when `NEWSINTEL_DISABLE_REMOTE_FETCH=true`.
- **Reliability masking**: many DB/cache/queue failures are silently downgraded to success responses, obscuring outages.
- **Observability gap**: no durable metrics/tracing; provider metrics are in-memory and reset on restart.
- **Readiness gap**: `/healthz` always returns OK even when dependencies are down.
- **Test coverage gap**: tests focus on happy-path API behavior and do not cover failure/security semantics deeply.
- **Deployment hardening gap**: container runs as root and no CI workflow is present for automated quality gates.

## Detailed Findings

| ID | Severity | Finding | Evidence |
|---|---|---|---|
| F1 | Critical | Authentication can be bypassed when `config.disableRemoteFetch` is true. `authorized` includes `config.disableRemoteFetch`, so any non-empty bearer token is accepted. This is unsafe if the env flag is accidentally enabled outside test contexts. | [src/lib/auth.ts:14](../src/lib/auth.ts), [src/config.ts:50](../src/config.ts) |
| F2 | High | User identity derivation is weak/collision-prone: `userKeyFromAuth` uses only last 12 chars of raw auth header, which can collide across users/tokens and leak coupling to header formatting. | [src/lib/userKey.ts:8](../src/lib/userKey.ts) |
| F3 | High | Failure semantics are often “success despite failure” (best-effort catches with no surfaced error), reducing correctness and SLO visibility. Examples: profile upsert/signals, feedback persistence fallback, news persistence fallback. | [src/services/profileProvider.ts:108](../src/services/profileProvider.ts), [src/routes/briefing.ts:47](../src/routes/briefing.ts), [src/lib/newsStore.ts:61](../src/lib/newsStore.ts) |
| F4 | High | Health endpoint is not a true readiness signal; `/healthz` always returns OK and does not probe DB/Redis/queue. This can cause bad pods/instances to remain in rotation. | [src/routes/healthz.ts:4](../src/routes/healthz.ts) |
| F5 | Medium | Operational status endpoint reports optimistic “up” in disable-remote mode and is auth-protected by same bypass-prone auth path, reducing trust in diagnostics under degraded/test flags. | [src/routes/ops.ts:13](../src/routes/ops.ts), [src/lib/auth.ts:14](../src/lib/auth.ts) |
| F6 | Medium | No graceful shutdown lifecycle for HTTP server, queue worker, Redis, or PG pool; startup fires scheduler/worker without coordinated teardown. Risk: leaked connections and in-flight work loss on deploy/scale-down. | [src/index.ts:8](../src/index.ts), [src/jobs/workers.ts:9](../src/jobs/workers.ts), [src/jobs/scheduler.ts:6](../src/jobs/scheduler.ts) |
| F7 | Medium | Tests are mostly route-level happy paths; limited negative testing for auth/workspace isolation, queue/db failures, and retry behavior. This weakens regression detection for high-risk paths. | [src/app.test.ts:5](../src/app.test.ts) |
| F8 | Medium | OpenAPI is manually assembled and not tied to route schemas/validation, increasing drift risk between contract and runtime behavior; request/query typing often uses loose casts. | [src/routes/openapi.ts:4](../src/routes/openapi.ts), [src/routes/news.ts:9](../src/routes/news.ts), [src/routes/briefing.ts:9](../src/routes/briefing.ts) |
| F9 | Low | Build includes test files in distributable output (`src/**/*.ts`), producing `dist/app.test.js` in runtime artifact. Not critical, but avoidable artifact noise. | [tsconfig.json:13](../tsconfig.json), [dist/app.test.js](../dist/app.test.js) |
| F10 | Low | Deployment hardening is incomplete: runtime container uses default root user; no CI workflow files found under `.github/workflows` for automated lint/test/build/release checks. | [Dockerfile:12](../Dockerfile), `.github/workflows` not present |

## Recommended Improvements (Ordered by Impact)
1. **Fix auth semantics immediately**
- Remove `config.disableRemoteFetch` from authorization decisions.
- Keep test-mode behavior explicit in tests via test keys or route-level test fixtures.
- Add tests proving unauthorized access remains blocked when remote fetch is disabled.

2. **Strengthen identity and multi-tenant isolation**
- Replace `userKeyFromAuth` with a stable hashed token subject (or explicit user ID from upstream auth).
- Add collision/tenant boundary tests.

3. **Make failures explicit and observable**
- Stop returning `success: true` for failed persistence/queue operations unless explicitly marked degraded.
- Introduce structured error codes and counters for DB/Redis/queue/provider failures.
- Log catches with context (`request_id`, `workspace_id`, operation name).

4. **Implement real liveness/readiness model**
- Keep `/healthz` minimal (process up) and add `/readyz` probing DB/Redis/queue.
- Ensure orchestration uses readiness endpoint before routing traffic.

5. **Add graceful shutdown and lifecycle management**
- Handle `SIGTERM`/`SIGINT`: stop accepting traffic, drain workers, close PG/Redis, then exit.
- Ensure scheduler and queue worker startup is conditional and coordinated.

6. **Increase test depth and quality gates**
- Add unit tests for auth, user key derivation, filter logic, and retry behavior.
- Add failure-path integration tests (DB unavailable, Redis unavailable, queue unavailable).
- Add lint/typecheck/test/build CI pipeline with required status checks.

7. **Tighten API contract and validation**
- Move to route-level JSON schemas for input/output with Fastify validation.
- Generate OpenAPI from route schemas to prevent drift.

8. **Harden deployment defaults**
- Run container as non-root user.
- Add startup migration strategy (or explicit pre-deploy migration job).
- Add runtime docs for env matrix, readiness probes, and rollback runbook.

## Release Readiness Score (0-100)
**63 / 100**

Scoring rationale:
- Architecture & organization: 16/20
- Reliability/error handling: 10/20
- Security & tenancy: 9/20
- Observability & operations: 9/15
- Testing & quality gates: 9/15
- Deployment readiness: 10/10

Release recommendation: **No-go** until F1 and F3 are addressed; conditional go after critical/high items are remediated and verified by tests.

## Next 7-day Action Plan

### Day 1
- Patch auth logic to require valid key in all modes.
- Add tests for unauthorized access with `NEWSINTEL_DISABLE_REMOTE_FETCH=true`.

### Day 2
- Replace `userKeyFromAuth` strategy with stable non-colliding identity derivation.
- Add tenant-isolation tests (`x-workspace-id` boundary cases).

### Day 3
- Refactor persistence/queue failure handling to explicit degraded/error responses.
- Add structured logs for all previously silent catches.

### Day 4
- Implement `/readyz` and update `/healthz` semantics.
- Add dependency probe tests/mocks for DB/Redis/queue status behavior.

### Day 5
- Add graceful shutdown flow for app, worker, Redis, and PG pool.
- Verify with controlled terminate tests (or scripted local validation).

### Day 6
- Add CI workflow (`lint`, `typecheck`, `test`, `build`) and protect main branch.
- Add static checks for `dist` artifact hygiene and schema drift.

### Day 7
- Production hardening pass: non-root container, deployment docs, rollback/runbook.
- Final release readiness re-score and go/no-go checkpoint.
