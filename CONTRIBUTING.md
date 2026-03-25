# Contributing

Thanks for contributing to NewsIntel API 👋

This guide is optimized for first-time contributors and aligned with the current CI gates (`typecheck`, `test:openapi-snapshot`, `test`, `build`).

---

## 1) Quick local setup (first run)

### Prerequisites
- Node.js 22+
- npm 10+
- Docker + Docker Compose (recommended for local Postgres/Redis)

### Step-by-step

```bash
git clone https://github.com/<your-user>/newsintel-api.git
cd newsintel-api
npm ci
cp .env.example .env
docker compose up -d postgres redis
npm run migrate:up
npm run dev
```

API should be available at `http://localhost:8090`.

Quick checks:

```bash
curl -sS http://localhost:8090/healthz
./scripts/smoke-local.sh
```

> Tip: for a fast full-stack spin-up, `docker compose up --build -d` also works (see README).

---

## 2) Where tests live + how to run subsets

CI runs these gates in order:
1. `npm run typecheck`
2. `npm run test:openapi-snapshot`
3. `npm test`
4. `npm run build`

Use the same gates locally before pushing.

### Test matrix

| Area | Main files | What to run locally |
|---|---|---|
| End-to-end API routes | `src/app.test.ts` | `npm test -- src/app.test.ts` |
| Self-service E2E journey (portal + generated keys) | `src/e2e.user-journey.test.ts` | `npm test -- src/e2e.user-journey.test.ts` |
| OAuth routes | `src/routes/oauth.test.ts` | `npm test -- src/routes/oauth.test.ts` |
| Scheduler | `src/jobs/scheduler.test.ts` | `npm test -- src/jobs/scheduler.test.ts` |
| Briefing engine | `src/services/briefingEngine.test.ts` | `npm test -- src/services/briefingEngine.test.ts` |
| Profile provider | `src/services/profileProvider.test.ts` | `npm test -- src/services/profileProvider.test.ts` |
| Crypto helpers | `src/lib/crypto.test.ts` | `npm test -- src/lib/crypto.test.ts` |
| Metrics | `src/lib/metrics.test.ts` | `npm test -- src/lib/metrics.test.ts` |

Run full suite:

```bash
npm test
```

When the OpenAPI contract changes intentionally, refresh the committed snapshot:

```bash
npm run test:openapi-snapshot:update
```

Run CI-equivalent validation before PR:

```bash
npm run typecheck
npm run test:openapi-snapshot
npm test
npm run build
```

---

## 3) Issue triage playbook (labels + priority)

We use an issue-driven flow. Start from an issue whenever possible.

### Core labels
- `needs-triage`: default intake label (new issue, not classified yet)
- `bug`: defect/regression
- `enhancement`: new capability or behavior improvement
- `good first issue`: low-risk starter task with clear acceptance criteria

> Labels are source-controlled in [`.github/labels.yml`](./.github/labels.yml) and synchronized by [`.github/workflows/label-sync.yml`](./.github/workflows/label-sync.yml).
> To update labels, edit the YAML file and open a PR; merge to `main` triggers sync automatically. Fork maintainers can run the same workflow with `workflow_dispatch`.

### Priority (recommended)
- `P0`: production breakage, security, data loss
- `P1`: important user-facing defect
- `P2`: normal feature/improvement work
- `P3`: backlog/nice-to-have

### Triage checklist
1. Reproduce (or request reproduction evidence).
2. Confirm scope (which endpoint/flow is impacted).
3. Add/adjust labels (`bug`/`enhancement`/`good first issue` + priority).
4. Define acceptance criteria in the issue description.
5. Link related docs/tests files that are likely to change.

---

## 4) Pull request checklist

Before opening PR, ensure:

- [ ] Branch is focused on a single issue/outcome.
- [ ] Docs updated (`README.md` and/or docs pages) when behavior/API changed.
- [ ] Tests added/updated for changed behavior.
- [ ] `npm run typecheck` passes.
- [ ] `npm test` passes.
- [ ] `npm run build` passes.
- [ ] Migrations included if schema changed (`migrations/*.sql`).
- [ ] PR description links the issue (`Closes #<number>` when applicable).
- [ ] Validation evidence included in PR body (command output snippets).

PR template already includes this quality bar at `.github/PULL_REQUEST_TEMPLATE/default.md`.

---

## 5) Versioning, changelog, and release flow

Release governance is documented in:
- [`docs/RELEASE_POLICY.md`](./docs/RELEASE_POLICY.md)
- [`CHANGELOG.md`](./CHANGELOG.md)

When your PR changes user-facing behavior, include a changelog-ready summary in the PR body (`Added`/`Changed`/`Fixed`), so maintainers can batch release notes consistently.

For release PRs, maintainers should:
1. Bump `package.json` version using SemVer criteria.
2. Move entries from `Unreleased` into a dated `CHANGELOG.md` release section.
3. Add `Upgrade Notes` in changelog/release notes when the release has breaking changes.
4. Re-run mandatory gates:
   ```bash
   npm run typecheck
   npm test
   npm run build
   ```
5. Merge release PR with green checks, then tag `vX.Y.Z`.

---

## 6) First contribution walkthrough (`good first issue`)

Example: "Add or improve schema/docs for `GET /sources`" (from roadmap candidate list).

1. **Pick issue**
   - Find an open issue labeled `good first issue`.
   - Comment: "I’d like to work on this."
2. **Create branch**
   ```bash
   git checkout -b feat/issue-<id>-sources-schema
   ```
3. **Implement scoped change**
   - Update only relevant files (route/schema/test/docs).
4. **Validate locally**
   ```bash
   npm run typecheck
   npm test -- src/app.test.ts
   npm test
   npm run build
   ```
5. **Commit + push**
   ```bash
   git add .
   git commit -m "feat: improve GET /sources schema and docs"
   git push -u origin feat/issue-<id>-sources-schema
   ```
6. **Open PR**
   - Fill PR template completely.
   - Link issue and paste validation evidence.
7. **Address review feedback**
   - Keep conversation in PR.
   - Re-run CI gates after updates.

That’s it — small scoped PRs with passing gates are the fastest path to merge.

---

## Secret hygiene

- **Never commit `.env` files** or any file containing real credentials.
- Use `.env.example` as a template with placeholder values only.
- Avoid hardcoding API keys, tokens, passwords, or secrets in source code.
- If you suspect a secret was accidentally committed, notify maintainers immediately and follow the rotation runbook in `SECURITY.md`.

## Commit style

Conventional commits are preferred (e.g. `feat:`, `fix:`, `docs:`).

## Related docs

- [README.md](./README.md)
- [docs/RELEASE_POLICY.md](./docs/RELEASE_POLICY.md)
- [CHANGELOG.md](./CHANGELOG.md)
- [docs/architecture.md](./docs/architecture.md)
- [docs/OPEN_SOURCE_ROADMAP.md](./docs/OPEN_SOURCE_ROADMAP.md)
- [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md)
- [SECURITY.md](./SECURITY.md)
- [SUPPORT.md](./SUPPORT.md)
