# Software Factory — Full Cycle Plan (2026-03-12)

## Phase: INVESTIGATE → PLAN → EXECUTE → VERIFY

### Audit Summary

| Area | Current State | Gap | Priority |
|------|--------------|-----|----------|
| Error tracking | None | No Sentry, no crash reporting | **P0** |
| Structured logging | Fastify default (pino) | No correlation IDs, no log levels policy | **P1** |
| Distributed tracing | None | No OpenTelemetry, no request tracing | **P2** |
| Sensitive-data leaks | `.env` committed in initial commit (cc2ba4e), later removed | Need git history scrub verification + pre-commit hook | **P0** |
| OSS quality | LICENSE, CONTRIBUTING, SECURITY, CoC present | Missing badges, no CLA, no CODEOWNERS | **P1** |
| README | Functional but plain | No ASCII logo, few badges, no quick-copy snippets | **P2** |
| Prometheus metrics | Custom in-memory impl | No external SDK, no Grafana dashboard template | **P1** |

---

## Workstreams & Issues

### P0 — Critical (before broader adoption)

#### 1. Sentry Integration Planning (`area:ops`, `priority:P0`, `size:M`)
- [ ] Evaluate `@sentry/node` + Fastify plugin
- [ ] Design: which errors to capture (unhandled, 5xx, queue failures)
- [ ] Plan DSN injection via env var (`SENTRY_DSN`)
- [ ] Scope: source maps, release tracking, environment tags
- [ ] Document rollout plan (opt-in via env, zero-cost when disabled)

#### 2. Sensitive-Data Leak Scan & Hardening (`area:security`, `priority:P0`, `size:S`)
- [ ] Verify `.env` not in any reachable git ref
- [ ] Scan source for hardcoded secrets (API keys, tokens, passwords)
- [ ] Add `.env` commit-block guidance to CONTRIBUTING.md
- [ ] Document credential rotation runbook in SECURITY.md

### P1 — High (near-term release)

#### 3. Observability Gap Audit & Structured Logging (`area:ops`, `priority:P1`, `size:M`)
- [ ] Audit current logging: Fastify pino defaults, no correlation IDs
- [ ] Plan structured log fields: requestId, workspace, userKey, duration
- [ ] Evaluate log drain strategy (stdout → collector → storage)
- [ ] Document observability architecture in `docs/`

#### 4. Open-Source Quality Audit (`area:docs`, `priority:P1`, `size:S`)
- [ ] Add CODEOWNERS file
- [ ] Verify issue/PR templates are complete
- [ ] Audit CONTRIBUTING.md for onboarding completeness
- [ ] Add `.github/FUNDING.yml` if applicable
- [ ] Validate LICENSE header consistency

### P2 — Important (follows core hardening)

#### 5. README Uplift with Badges & ASCII Logo (`area:docs`, `priority:P2`, `size:S`)
- [ ] Design ASCII logo for NewsIntel API
- [ ] Add shields.io badges: CI, license, Node version, TypeScript, Docker
- [ ] Add quick-start copy-paste block
- [ ] Ensure mobile-friendly rendering

---

## Execution Order

```
P0 #1 Sentry Planning  ──┐
P0 #2 Sensitive-Data Scan ┼── execute first (parallel)
P1 #3 Observability Audit ┘
P1 #4 OSS Quality Audit  ─── execute second
P2 #5 README Uplift       ─── execute third
```
