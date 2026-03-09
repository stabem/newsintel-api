# Security Audit Report: newsintel-api

## Executive Summary
This repository is **not security-ready for production** in its current state. The most serious issues are: (1) authentication can fail open when `NEWSINTEL_DISABLE_REMOTE_FETCH=true` (or test-related env flags are set), (2) insecure default API credentials are embedded in runtime config and examples, and (3) tenant identity is weakly derived from user-controlled headers and token suffixes, allowing cross-tenant/user confusion. Container/runtime hardening is also insufficient for internet-facing deployment.

Key strengths found: SQL access is consistently parameterized (low SQL injection risk in current code paths), `.env` is gitignored, and basic rate limiting is present.

## Threat Model
- **Primary assets**
  - API authentication secrets (`API_KEYS`, workspace keys)
  - User profile data (`user_profiles`, `user_profile_signals`, `profile_sync_jobs`)
  - Operational telemetry (`/ops/status` provider/runtime status)
  - Database and Redis availability/integrity
- **Likely attackers**
  - External unauthenticated internet clients
  - Authenticated but low-privilege tenants attempting cross-tenant data access
  - Opportunistic scanners targeting exposed Postgres/Redis and weak defaults
- **Main entry points**
  - HTTP API routes (`/briefing`, `/profile*`, `/news/search`, `/ops/status`)
  - Environment variables and deployment config (`Dockerfile`, `docker-compose.yml`)
  - Outbound provider fetches (RSS/Nitter/GDELT/Guardian)

## Findings

### 1) Authentication fail-open when remote fetch is disabled
- **Severity:** High
- **Impact:** Any request with a non-empty bearer token can be accepted if `NEWSINTEL_DISABLE_REMOTE_FETCH=true`, `NODE_ENV=test`, or `TAP` is set, bypassing API key verification entirely.
- **Why it matters:** A production misconfiguration (or inherited env variable) can silently disable effective auth.
- **Evidence:**
  - `authorized = Boolean(token) && (... || config.disableRemoteFetch)` in [`src/lib/auth.ts`](../src/lib/auth.ts)
  - `disableRemoteFetch` set from env flags in [`src/config.ts`](../src/config.ts)
- **References:** `src/lib/auth.ts:14`, `src/config.ts:50-53`

### 2) Insecure default credentials and permissive fallback API key
- **Severity:** High
- **Impact:** If env vars are unset or copied from examples, service may run with known key `dev-newsintel-key`.
- **Why it matters:** Predictable shared credentials allow trivial unauthorized API access.
- **Evidence:**
  - Runtime fallback to `dev-newsintel-key` in [`src/config.ts`](../src/config.ts)
  - Same key in examples [` .env.example`](../.env.example)
- **References:** `src/config.ts:33`, `.env.example:3`, `.env.example:5`

### 3) Weak tenant/user identity model allows scope confusion
- **Severity:** High
- **Impact:** Tenant context is taken directly from client-supplied `x-workspace-id`; user identity is reduced to last 12 chars of auth header. Different credentials can collide, and a global API key can impersonate any workspace header.
- **Why it matters:** Multi-tenant isolation can be bypassed or become inconsistent, causing cross-tenant data leakage/corruption.
- **Evidence:**
  - Unverified workspace header parsing in [`src/lib/userKey.ts`](../src/lib/userKey.ts)
  - User key derived from `authHeader.slice(-12)` in same file
  - Routes use this derived key for profile and job scoping in [`src/routes/profile.ts`](../src/routes/profile.ts) and [`src/routes/briefing.ts`](../src/routes/briefing.ts)
- **References:** `src/lib/userKey.ts:3-11`, `src/routes/profile.ts:17-18`, `src/routes/briefing.ts:11-13`

### 4) Missing schema-level input validation on API routes
- **Severity:** Medium
- **Impact:** Requests accept unbounded/unchecked body and query fields (e.g., `free_text`, `x_username`, `signal`, `limit`, `since_hours`) with loose coercion via `Number(...)` and raw object casts.
- **Why it matters:** Increases risk of abuse, DoS via oversized payloads, inconsistent behavior, and malformed data persistence.
- **Evidence:**
  - Raw casts from `request.body`/`request.query` without Fastify schema validation in routes
- **References:** `src/routes/profile.ts:19-21`, `src/routes/briefing.ts:31-33`, `src/routes/news.ts:9-17`, `src/services/briefingEngine.ts:56-64`

### 5) Sensitive operational details exposed to any authenticated API key
- **Severity:** Medium
- **Impact:** `/ops/status` reveals DB/Redis/queue health and provider error telemetry to all authenticated clients.
- **Why it matters:** A compromised low-priv key gains internal infrastructure visibility useful for lateral movement/recon.
- **Evidence:** [`src/routes/ops.ts`](../src/routes/ops.ts)
- **References:** `src/routes/ops.ts:10-24`, `src/routes/ops.ts:60-69`

### 6) Container and compose runtime are not production-hardened
- **Severity:** Medium
- **Impact:** Runtime container runs as root; no non-root `USER`, no filesystem hardening; compose exposes Postgres/Redis to host with weak static credentials.
- **Why it matters:** Increases blast radius of container compromise and local/adjacent network attack surface.
- **Evidence:**
  - No `USER` in Docker runtime stage [`Dockerfile`](../Dockerfile)
  - Host port exposure and weak DB creds in [`docker-compose.yml`](../docker-compose.yml)
- **References:** `Dockerfile:12-20`, `docker-compose.yml:17-21`, `docker-compose.yml:28-29`

### 7) Rate limiting is fail-open on internal errors
- **Severity:** Low
- **Impact:** On rate limiter errors, requests are allowed (`skipOnError: true`).
- **Why it matters:** During limiter/storage faults, abuse protection may silently disappear.
- **Evidence:** [`src/app.ts`](../src/app.ts)
- **References:** `src/app.ts:15-19`

### 8) Dependency vulnerability status could not be verified in this environment
- **Severity:** Low
- **Impact:** Known CVEs may exist but were not assessable due offline audit failure.
- **Why it matters:** No current SCA signal means residual dependency risk.
- **Evidence:** `npm audit --omit=dev --json` failed DNS resolution (`EAI_AGAIN`)
- **References:** local command execution result during audit

## Evidence (File Paths)
- `src/lib/auth.ts`
- `src/config.ts`
- `src/lib/userKey.ts`
- `src/routes/profile.ts`
- `src/routes/briefing.ts`
- `src/routes/news.ts`
- `src/routes/ops.ts`
- `src/app.ts`
- `Dockerfile`
- `docker-compose.yml`
- `.env.example`
- `migrations/*.sql`
- `package.json`, `package-lock.json`

## Recommended Fixes (Prioritized)
1. **Block auth bypass immediately (P0)**
   - Remove `config.disableRemoteFetch` from auth allow-logic.
   - Keep `disableRemoteFetch` only for provider fetch behavior, never authorization.
   - Add startup guard: refuse boot in non-test env when API key set is empty or default.
2. **Replace weak/default keys and rotate secrets (P0)**
   - Remove `dev-newsintel-key` fallback from code.
   - Require explicit strong keys via env/secrets manager.
   - Rotate all existing API keys and DB/Redis credentials used in any shared environments.
3. **Enforce real tenant/user identity boundaries (P0/P1)**
   - Bind workspace to credential (token claims or server-side mapping), not a free header.
   - Replace `userKeyFromAuth(...slice(-12))` with stable cryptographic identity (e.g., HMAC/JWT subject).
   - Add tests proving cross-tenant and cross-user isolation.
4. **Add strict request validation (P1)**
   - Define Fastify schemas for every route body/query/params.
   - Enforce max lengths (`free_text`, `x_username`), enum constraints (`signal`, `mode`), and numeric bounds.
5. **Restrict ops endpoints (P1)**
   - Gate `/ops/status` with an admin-only credential/scope, or disable in production.
   - Remove provider error internals from tenant-facing responses.
6. **Harden deployment baseline (P1)**
   - Run container as non-root (`USER node` or dedicated uid).
   - In compose/prod: avoid publishing Postgres/Redis ports publicly; require auth/TLS where applicable.
   - Add `read_only`, dropped Linux capabilities, and resource limits where feasible.
7. **Improve abuse resistance and observability (P2)**
   - Change rate limiting to fail-closed or at least emit high-severity alerts when limiter errors occur.
   - Add explicit CORS policy (if browser clients are expected) and security headers.
8. **Dependency hygiene (P2)**
   - Run `npm audit` in CI with network access and fail threshold.
   - Add automated dependency update cadence and CVE triage workflow.

## Security Hardening Checklist
- [ ] Remove auth bypass linkage to `disableRemoteFetch`
- [ ] Eliminate hardcoded/default API key fallback in runtime
- [ ] Rotate all API/DB/Redis secrets
- [ ] Implement tenant binding to credential identity
- [ ] Replace `userKey` derivation with collision-resistant identifier
- [ ] Add route schemas + payload size limits + strict content-type checks
- [ ] Restrict `/ops/status` to admin scope or internal network
- [ ] Set container non-root user and runtime hardening flags
- [ ] Stop exposing Postgres/Redis ports in production profiles
- [ ] Enable centralized structured security logging + alerting
- [ ] Add CI SCA (`npm audit`/Snyk/Dependabot) and enforce policy gates
- [ ] Add security regression tests (auth bypass, tenant isolation, input validation)

## Final Security Readiness Score (0-100)
**43 / 100**

Scoring rationale: core API functionality exists, SQL injection risk appears low due parameterized queries, and basic rate limiting is present; however, authentication bypass risk under common env flags, weak default credentials, and tenant identity weaknesses are major blockers for production readiness.

## Residual Risks (Even if high-priority fixes are implemented)
- External feed ingestion remains trust-boundary sensitive (malformed/hostile upstream content can still affect ranking/data quality).
- Operational metadata exposure must be continually reviewed as new diagnostics are added.
- Dependency risk posture depends on continuous audit/update process, not one-time review.
