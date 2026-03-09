# Security Audit Report: newsintel-api

Date: 2026-03-09

## Executive Summary
Current state is **much improved** versus the previous baseline: auth no longer fails open when remote fetch is disabled, default weak API keys were removed, user key derivation now uses SHA-256, and CI enforces typecheck/test/build on pushes and PRs.

There are still medium-priority hardening gaps before internet-facing production at scale: route-level input schemas are still loose, `/ops/status` is available to any authenticated key, and container runtime is still root by default.

## Findings

### 1) Auth bypass via disable-remote flag: **resolved**
- **Status:** Fixed
- **What changed:** Authorization now requires key membership (`API_KEYS` global or workspace-scoped keys) regardless of `NEWSINTEL_DISABLE_REMOTE_FETCH`.
- **Evidence:** `src/lib/auth.ts`
- **Regression coverage:** `src/app.test.ts` has unauthorized/invalid-token tests under `NEWSINTEL_DISABLE_REMOTE_FETCH=true`.

### 2) Weak default API key fallback: **resolved**
- **Status:** Fixed
- **What changed:** runtime now fails fast in non-test mode if `API_KEYS`/`API_KEY` is missing; no hardcoded permissive fallback.
- **Evidence:** `src/config.ts`, `.env.example`

### 3) Tenant/user identity robustness: **partially resolved**
- **Severity:** Medium
- **Current state:** `userKeyFromAuth` now hashes token (`sha256`) and prefixes workspace, reducing collisions vs previous suffix-based derivation.
- **Remaining risk:** workspace is still header-driven (`x-workspace-id`) and depends on key mapping discipline.
- **Evidence:** `src/lib/userKey.ts`, `src/lib/auth.ts`

### 4) Missing strict route schemas: **open**
- **Severity:** Medium
- **Impact:** Several body/query fields still use loose casts and numeric coercion.
- **Evidence:** `src/routes/news.ts`, `src/routes/briefing.ts`, `src/routes/profile.ts`

### 5) Ops endpoint exposure scope: **open**
- **Severity:** Medium
- **Impact:** `/ops/status` exposes DB/Redis/queue/provider runtime status to any valid API key.
- **Evidence:** `src/routes/ops.ts`

### 6) Container hardening: **open**
- **Severity:** Medium
- **Impact:** runtime image has no non-root `USER` and no additional runtime hardening flags.
- **Evidence:** `Dockerfile`

## Positive Controls Verified
- Parameterized SQL use in current DB write/read paths.
- `.env` ignored by git.
- Rate limiting enabled.
- CI workflow present (`.github/workflows/ci.yml`) with `npm ci`, `typecheck`, `test`, `build`.

## Recommended Next Actions (priority)
1. Add Fastify route schemas + payload bounds for all public endpoints.
2. Restrict `/ops/status` to admin scope/key class (or separate internal endpoint).
3. Run container as non-root and document hardened runtime profile.
4. Add security-focused CI checks (`npm audit` policy, optionally dependency bot).

## Security Readiness Score (0-100)
**74 / 100**

Rationale: critical auth/default-secret issues were fixed and covered by tests, but schema validation and operational exposure/hardening work are still pending.
