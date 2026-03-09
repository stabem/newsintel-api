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
- Add/adjust tests when behavior changes.
- Document API or env var changes in `README.md`.
- For DB changes, include migration files in `migrations/`.

## Commit style

Conventional commits are preferred (e.g. `feat:`, `fix:`, `docs:`).
