```
 _   _                 ___       _       _      _    ____ ___
| \ | | _____      _____|_ _|_ __ | |_ ___| |    / \  |  _ \_ _|
|  \| |/ _ \ \ /\ / / __|| || '_ \| __/ _ \ |   / _ \ | |_) | |
| |\  |  __/\ V  V /\__ \| || | | | ||  __/ |  / ___ \|  __/| |
|_| \_|\___| \_/\_/ |___/___|_| |_|\__\___|_| /_/   \_\_|  |___|
```

[![CI](https://github.com/stabem/newsintel-api/actions/workflows/ci.yml/badge.svg)](https://github.com/stabem/newsintel-api/actions/workflows/ci.yml)
[![License: ISC](https://img.shields.io/badge/license-ISC-blue.svg)](./LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Node](https://img.shields.io/badge/node-%3E%3D22-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Docker](https://img.shields.io/badge/Docker-ready-2496ED?logo=docker&logoColor=white)](./Dockerfile)
[![MCP](https://img.shields.io/badge/MCP-compatible-6f42c1)](./integrations/newsintel-mcp/)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](./CONTRIBUTING.md)
[![code style: biome](https://img.shields.io/badge/code_style-biome-60a5fa.svg)](https://biomejs.dev/)

# NewsIntel API

Personalized, multi-workspace news intelligence API for AI integrations and agent workflows.

**Primary use-case:** connect your AI tools (MCP/agents) or use the hosted portal at **https://newsintelapi.com/portal**.

Self-hosting is supported, but it is a secondary path for advanced teams that need full infrastructure control.

## Features at a Glance

| Feature | Description |
|---|---|
| Multi-workspace auth | API key isolation per workspace with dynamic key provisioning |
| News aggregation | RSS (100+ sources), GDELT, Guardian API |
| Personalized briefings | Topic/country/bias/language filters with relevance ranking |
| Agent-friendly output | `/briefing/agent` for LLM/AI agent consumption |
| Profile sync | Manual, X-browser, X-API modes with async queue |
| Feedback loop | Like/skip/save/irrelevant signals influence ranking |
| Prometheus metrics | SLO and traffic metrics with bounded cardinality |
| Grafana dashboards | Provisioned templates for Overview + HTTP dashboards |
| Sentry error tracking | Opt-in via `SENTRY_DSN` with PII scrubbing |
| OpenTelemetry tracing | Opt-in via `OTEL_EXPORTER_OTLP_ENDPOINT` (Fastify/HTTP/pg/ioredis) |
| MCP server | AI agent integration via Model Context Protocol |
| Self-serve portal | X OAuth onboarding with dark-mode dashboard |

## Quickstart (Hosted-first)

### Option A — Recommended (no self-host): use hosted API/portal

1. Open **https://newsintelapi.com/portal**
2. Connect your account (X OAuth flow) and generate your API key
3. Use the key from your AI agent / integration client

Example call:

```bash
curl -sS "https://newsintelapi.com/v1/briefing?format=digest&limit=6" \
  -H "Authorization: Bearer <YOUR_API_KEY>"
```

For AI tooling, prefer MCP integration: [`integrations/newsintel-mcp/`](./integrations/newsintel-mcp/)

### Option B — Self-host (advanced)

```bash
# 1. Clone and configure
git clone https://github.com/stabem/newsintel-api.git
cd newsintel-api
cp .env.example .env

# 2. Start everything (API + Postgres + Redis)
docker compose up --build -d

# 3. Verify it works
curl -sS http://localhost:8090/healthz

# 4. Authenticated briefing
curl -sS "http://localhost:8090/v1/briefing?format=digest&limit=6" \
  -H "Authorization: Bearer dev-newsintel-key"
```

Services (self-host): **API** `localhost:8090` | **Postgres** `localhost:5436` | **Redis** `localhost:6386`

> For full DB features: `npm ci && npm run migrate:up`

### Local dev (without Docker for API)

```bash
npm ci && cp .env.example .env
docker compose up -d postgres redis
npm run migrate:up && npm run dev
```

## Prerequisites

- Node.js 22+ / npm 10+
- PostgreSQL 16+ / Redis 7+
- Optional: `GUARDIAN_API_KEY` for Guardian provider

## Core Endpoints

Full reference: [`docs/api-reference.md`](./docs/api-reference.md) | OpenAPI schema: `GET /openapi.json`

**Public:**

| Method | Path | Description |
|---|---|---|
| `GET` | `/healthz` | Liveness check |
| `GET` | `/readyz` | Readiness check (DB/Redis/queue) |
| `GET` | `/metrics` | Prometheus metrics |
| `GET` | `/openapi.json` | OpenAPI 3.0.3 schema |

**Authenticated** (Bearer token required):

| Method | Path | Description |
|---|---|---|
| `GET` | `/v1/briefing` | Main briefing endpoint |
| `GET` | `/v1/briefing/agent` | Agent-optimized digest |
| `GET` | `/v1/news/search` | Search/aggregate news |
| `POST` | `/v1/profile/sync` | Sync profile (manual/x-browser/x-api) |
| `GET` | `/v1/ops/status` | Operational status (+ `x-ops-admin-key`) |
| `POST` | `/v1/keys` | Provision dynamic API key |

## Run Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Start API in dev mode with `tsx` |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run compiled API from `dist/index.js` |
| `npm test` | Run test suite (`src/**/*.test.ts`) |
| `npm run lint` | Run Biome linter |
| `npm run typecheck` | TypeScript type checking |
| `npm run migrate:up` | Apply SQL migrations |

## Testing

```bash
npm run lint && npm run typecheck && npm test && npm run build
```

OpenAPI contract snapshot: `npm run test:openapi-snapshot:update` when schema changes intentionally.

## MCP Integration

For AI-agent integrations (the main OSS use case), this repo ships a standalone MCP server: [`integrations/newsintel-mcp/`](./integrations/newsintel-mcp/)

Tools: `sync_profile`, `get_profile`, `get_news_briefing` — see [`integrations/newsintel-mcp/README.md`](./integrations/newsintel-mcp/README.md)

## Documentation

Full documentation: [`docs/`](./docs/)

| Document | Description |
|---|---|
| [`docs/architecture.md`](./docs/architecture.md) | System overview, runtime components, data flow |
| [`docs/api-reference.md`](./docs/api-reference.md) | Endpoints, query params, response fields, examples |
| [`docs/configuration.md`](./docs/configuration.md) | All environment variables and scheduler config |
| [`docs/observability.md`](./docs/observability.md) | Metrics, logging, error tracking, health checks |
| [`docs/operations.md`](./docs/operations.md) | Docker, container hardening, troubleshooting |
| [`docs/portal.md`](./docs/portal.md) | Self-serve portal and dashboard |
| [`docs/RELEASE_POLICY.md`](./docs/RELEASE_POLICY.md) | Versioning and release checklist |
| [`CONTRIBUTING.md`](./CONTRIBUTING.md) | Contributor guide, PR checklist, test matrix |
| [`SUPPORT.md`](./SUPPORT.md) | Community support channels, response expectations, maintenance status |
| [`SECURITY.md`](./SECURITY.md) | Vulnerability reporting, credential rotation |
| [`CHANGELOG.md`](./CHANGELOG.md) | Release history |

## Contributing

See [`CONTRIBUTING.md`](./CONTRIBUTING.md) for the full guide. Quick flow:

1. Fork and create a feature branch
2. Make scoped changes with tests
3. Run: `npm run lint && npm run typecheck && npm test && npm run build`
4. Open a PR linking the issue

## Roadmap

- Source registry: file-based → DB-managed
- News persistence: optimize bulk inserts
- API pagination and richer query semantics

See [`docs/OPEN_SOURCE_ROADMAP.md`](./docs/OPEN_SOURCE_ROADMAP.md) for the full roadmap.
