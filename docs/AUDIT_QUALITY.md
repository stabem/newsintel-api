# Code Quality & OSS Readiness Audit

Date: 2026-03-09
Repository: `newsintel-api`

## Executive Summary
The project is in a solid state for a small OSS API: modular architecture, deterministic test mode, endpoint-level E2E coverage for documented routes, and CI checks running on PR/push.

Remaining quality debt is mostly **medium/low**: limited request schema validation, optimistic degradation responses in some persistence paths, and runtime container hardening/documentation polish.

## Coverage Review: README endpoints vs E2E tests
All README-documented endpoints are covered in `src/app.test.ts`:

- `GET /healthz`
- `GET /readyz`
- `GET /openapi.json`
- `GET /profile`
- `POST /profile/sync`
- `GET /profile/sync`
- `GET /profile/sync/:syncJobId`
- `GET /sources`
- `GET /news/search`
- `GET /briefing`
- `GET /briefing/agent`
- `POST /briefing/feedback`
- `GET /ops/status`

Also covered:
- Auth negative paths (missing/invalid token) across protected routes
- Workspace isolation for profile sync jobs (`403 forbidden_job_scope`)
- Limit clamping checks for `/news/search`
- Invalid payload check for `/briefing/feedback`
- New check added: workspace-scoped API key accepted only in its workspace
- New check added: `/profile/sync` rejects invalid `mode` with `400 invalid_mode`

## Test Quality Assessment
Strengths:
- Deterministic execution (`NEWSINTEL_DISABLE_REMOTE_FETCH=true` in test script)
- Useful assertions on status + payload contract (not status-only)
- Includes negative scenarios for auth and scope isolation

Gaps:
- Route schema validation is still mostly manual; tests reflect runtime behavior but contract rigor could improve.
- More failure-path tests (DB/Redis unavailable outside test mode) would improve confidence for degraded behavior.

## OSS Hygiene Review
Checked files:
- `README.md`
- `CONTRIBUTING.md`
- `SECURITY.md`
- `CODE_OF_CONDUCT.md`
- `LICENSE`
- `.github/workflows/ci.yml`

Result: baseline OSS hygiene is coherent.

Notable doc alignment fix in this audit:
- README no longer claims CI is missing; now states CI runs typecheck/test/build.

## Prioritized Improvements
1. Add Fastify JSON schemas for query/body/params across routes.
2. Add dedicated lint/format script (and include in CI).
3. Harden runtime container (`USER` non-root) and document deployment hardening profile.
4. Add a small non-test integration smoke profile for dependency availability checks.

## Quality Readiness Score (0-100)
**82 / 100**

Rationale: endpoint coverage and CI quality gates are good; remaining issues are medium-priority hardening/contract maturity, not critical blockers.
