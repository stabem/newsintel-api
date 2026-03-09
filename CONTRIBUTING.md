# Contributing

Thanks for contributing to NewsIntel API.

## Development setup

```bash
npm ci
cp .env.example .env
npm run migrate:up
npm run dev
```

## Before opening a PR

Run locally:

```bash
npm run typecheck
npm test
npm run build
```

## Pull request rules

- Keep PRs focused and small.
- Every feature change must include tests.
- User-facing/API changes must be documented in `README.md` in the same PR.
- For endpoint/features, prefer E2E coverage (`src/app.test.ts`) covering happy path + key negative paths.
- For DB changes, include migration files in `migrations/`.

## Commit style

Conventional commits are preferred (e.g. `feat:`, `fix:`, `docs:`).
