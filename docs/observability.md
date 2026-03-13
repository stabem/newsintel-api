# Observability Architecture

## Overview

NewsIntel API provides a layered observability stack designed for container-native deployments.

```
┌─────────────────────────────────────────────┐
│                 Consumers                    │
│   Prometheus  ·  Grafana  ·  Sentry  ·  ELK │
└──────┬────────────┬───────────┬──────────────┘
       │            │           │
  ┌────▼────┐  ┌────▼────┐  ┌──▼───────┐
  │ Metrics │  │  Logs   │  │  Errors  │
  │ /metrics│  │ stdout  │  │  Sentry  │
  └─────────┘  └─────────┘  └──────────┘
```

## Metrics (Prometheus)

**Endpoint:** `GET /metrics` (text/plain; version=0.0.4)

| Metric | Type | Labels | Purpose |
|--------|------|--------|---------|
| `briefing_generated_total` | counter | workspace, status | Briefing generation rate |
| `briefing_latency_seconds` | histogram | workspace, status | Briefing response time |
| `sync_failures_total` | counter | workspace, mode, stage | Sync failure rate |
| `sync_duration_seconds` | histogram | workspace, mode, status | Sync job duration |
| `briefing_cache_requests_total` | counter | workspace, result | Cache hit/miss rate |
| `briefing_cache_hit_ratio` | gauge | workspace | Cache effectiveness |
| `auth_degraded_mode` | gauge | _(none)_ | Dynamic API key auth degraded state (0 healthy, 1 degraded) |
| `http_requests_total` | counter | method, route, status | HTTP request rate and status-code distribution |
| `http_request_duration_seconds` | histogram | method, route, status | HTTP request latency distribution |

**Label cardinality:**
- Workspace labels are bounded to 100 values; overflow goes to `__overflow`.
- HTTP route labels use Fastify route templates (for example `/v1/profile/sync/:syncJobId`) to avoid path-param cardinality explosion.

## Logging

Fastify uses **pino** (built-in) for structured JSON logging to stdout.

### Log levels policy

| Level | When |
|-------|------|
| `error` | Unhandled exceptions, 5xx responses, queue worker failures |
| `warn` | Auth failures (4xx), degraded mode, cache/DB fallbacks |
| `info` | Request lifecycle, scheduler events, startup/shutdown |
| `debug` | Provider fetch details, cache operations (disabled in production) |

### Request context

Every request log includes:
- `reqId` (Fastify auto-generated request ID)
- `method`, `url` (path only, query strings stripped)
- `statusCode`, `responseTime`

### Sensitive data scrubbing

- Request URL serializer strips query parameters (prevents token leakage in logs)
- Authorization headers are never logged
- Error messages are sanitized before external transmission

## Error Tracking (Sentry)

**Opt-in via `SENTRY_DSN` environment variable.** Zero overhead when unset.

### Captured events
- Unhandled exceptions (global)
- 5xx API responses
- Queue worker failures
- Scheduler retry exhaustion

### Scrubbed fields
- `authorization` header
- `x-ops-admin-key` header
- `cookie` header
- Request bodies containing tokens

### Configuration

| Env var | Default | Description |
|---------|---------|-------------|
| `SENTRY_DSN` | _(empty)_ | Sentry project DSN (opt-in) |
| `SENTRY_ENVIRONMENT` | `NODE_ENV` | Environment tag |
| `SENTRY_RELEASE` | _(empty)_ | Release version for source map correlation |

## Health Checks

| Endpoint | Purpose | Auth |
|----------|---------|------|
| `GET /healthz` | Liveness (process up) | None |
| `GET /readyz` | Readiness (DB/Redis/queue) | Optional (details require Bearer) |
| `GET /v1/ops/status` | Full operational status | Bearer + x-ops-admin-key |

## Recommended Alerting Rules

Version-controlled Prometheus rules and config live in:

- `prometheus/alerts.yml`
- `prometheus/prometheus.yml`
- `prometheus/alertmanager.yml`

Key SLOs monitored by rules:
- Briefing p95 latency < 2s
- Sync failure rate < 5%
- Cache hit ratio > 50%
- Health check availability > 99.5%

## Grafana Dashboards

Versioned dashboard templates and provisioning are included for fast setup:

- `grafana/dashboards/newsintel-overview.json`
  - Briefing SLOs: generation rate, p50/p95/p99 latency, error rate
  - Cache performance: hit ratio
  - Sync health: failure rate and p95 duration
  - System overview: `up` status + `auth_degraded_mode`
- `grafana/dashboards/newsintel-http.json`
  - Request rate by route/method
  - Request rate by status code
  - Latency percentiles by route
  - Top-10 slowest endpoints (p95)
- `grafana/provisioning/`
  - Datasource provisioning (`Prometheus` uid `prometheus`)
  - Dashboard auto-loading from `/var/lib/grafana/dashboards`

### Access (docker-compose monitoring profile)

```bash
docker compose --profile monitoring up -d
# Prometheus: http://localhost:9090
# Grafana:    http://localhost:3000 (admin/admin)
```

In Grafana, open folder **NewsIntel** and select:
- **NewsIntel Overview**
- **NewsIntel HTTP**

### Local validation

```bash
# Validate alert syntax
if command -v promtool >/dev/null 2>&1; then
  promtool check rules prometheus/alerts.yml
else
  docker run --rm -v $(pwd)/prometheus:/prometheus prom/prometheus promtool check rules /prometheus/alerts.yml
fi

# Validate dashboard JSON templates
python3 -m json.tool grafana/dashboards/newsintel-overview.json >/dev/null
python3 -m json.tool grafana/dashboards/newsintel-http.json >/dev/null

# Bring up monitoring profile
docker compose --profile monitoring up -d
# Rules UI: http://localhost:9090/rules
```
