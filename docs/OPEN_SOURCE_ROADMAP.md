# Open Source Roadmap (v0.2)

## Goal
Make `newsintel-api` easy to adopt, easy to contribute, and reliable for community usage.

## Milestone 1 — OSS Foundation (Done)
- Public README with setup/run docs
- Security and quality audit docs
- Contributing / Code of Conduct / Security policy / License
- CI pipeline (typecheck + test + build)
- Full endpoint E2E baseline

## Milestone 2 — Contributor Experience
- [ ] Add `good first issue` tasks (see candidates below)
- [x] Add architecture diagram (`docs/architecture.md`)
- [ ] Add local dev troubleshooting matrix
- [x] Add release notes/changelog policy (`docs/RELEASE_POLICY.md`)

## Milestone 3 — API Contract Quality
- [ ] Add Fastify schemas on all routes
- [ ] Generate OpenAPI from schemas to avoid drift
- [x] Add contract tests for key routes (`openapi.snapshot.test.ts`)

## Milestone 4 — Operational Hardening
- [x] Add `/readyz` readiness endpoint
- [x] Add graceful shutdown (`SIGTERM`/`SIGINT`) — `src/shutdown.test.ts`
- [x] Restrict `/ops/status` to admin scope — requires bearer + `x-ops-admin-key`
- [x] Run runtime container as non-root user — `USER node` in Dockerfile

## Candidate `good first issue` list
1. Add route schema for `GET /sources`
2. Add route schema for `POST /briefing/feedback`
3. Add route schema for `GET /news/search`
4. Add docs page for workspace auth examples
5. Improve test naming/reporting for endpoint matrix

## Contribution quality bar
Every feature PR should include:
- docs update
- E2E update (when behavior/API changes)
- passing CI (typecheck, test, build)
