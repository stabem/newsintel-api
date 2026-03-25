# API Reference

Full OpenAPI schema: `GET /openapi.json`

## Public Endpoints

| Method | Path | Description |
|---|---|---|
| `GET` | `/healthz` | Liveness check (process is up) |
| `GET` | `/readyz` | Readiness check (DB/Redis/queue); 200 when ready, 503 when not |
| `GET` | `/openapi.json` | OpenAPI 3.0.3 schema |
| `GET` | `/metrics` | Prometheus text exposition (protect at network level) |
| `GET` | `/portal` | Web portal HTML |
| `POST` | `/oauth/x/start` | Start OAuth2 PKCE flow (public, no bearer) |
| `GET` | `/oauth/x/callback` | OAuth2 callback (validates state, provisions API key) |

## Authenticated Endpoints (Bearer token required)

### Keys

| Method | Path | Description |
|---|---|---|
| `POST` | `/v1/keys` | Provision a new dynamic API key (plaintext returned once) |
| `GET` | `/v1/keys` | List key metadata (never returns secrets) |
| `POST` | `/v1/keys/:id/revoke` | Revoke a dynamic API key |

### Profile

| Method | Path | Description |
|---|---|---|
| `GET` | `/v1/profile` | Current normalized profile |
| `POST` | `/v1/profile/sync` | Sync profile (mode: `manual`, `x-browser`, `x-api`); accepts `topics: string[]` |
| `GET` | `/v1/profile/sync` | List recent sync jobs |
| `GET` | `/v1/profile/sync/:syncJobId` | Fetch one sync job status |

### News & Briefing

| Method | Path | Description |
|---|---|---|
| `GET` | `/v1/sources` | List source registry (`id`, `name`, `bias_label`, `reliability_score`, `enabled`, `tags`) |
| `GET` | `/v1/news/search` | Search/aggregate news |
| `GET` | `/v1/briefing` | Main briefing endpoint |
| `GET` | `/v1/briefing/agent` | Agent-optimized digest response |
| `POST` | `/v1/briefing/feedback` | Store feedback signal (`like`, `skip`, `save`, `irrelevant`) |

### Operations

| Method | Path | Description |
|---|---|---|
| `GET` | `/v1/ops/status` | Full operational status (requires bearer + `x-ops-admin-key`) |
| `POST` | `/v1/hooks/trigger-sync` | Trigger async sync (returns `202 Accepted`) |

## Common Headers

- `Authorization: Bearer <api_key>` (required for authenticated endpoints)
- `x-workspace-id: <workspace>` (optional, defaults to `DEFAULT_WORKSPACE_ID`)
- `x-ops-admin-key: <ops_admin_secret>` (required for `/v1/ops/status`)

## Deprecation Signaling (RFC 8594)

Legacy unversioned aliases (for example `/briefing`, `/profile`, `/sources`) redirect to `/v1/*` and include machine-readable lifecycle headers:

- `Deprecation: true`
- `Link: </v1/...>; rel="successor-version"`
- `Sunset: <HTTP-date>` when a removal date is configured

Example:

```http
HTTP/1.1 302 Found
Location: /v1/briefing
Deprecation: true
Link: </v1/briefing>; rel="successor-version"
Sunset: Sat, 01 Aug 2026 00:00:00 GMT
```

Configuration:

- `LEGACY_API_SUNSET` (optional): accepted date/time string converted to HTTP-date and applied as `Sunset` for all legacy aliases.

## Query Parameters

| Endpoints | Parameters |
|---|---|
| `/v1/briefing`, `/v1/news/search` | `country`, `topics`, `bias`, `since_hours`, `limit`, `lang` |
| `/v1/briefing` | `format=digest`, `for_agent=1` |

### Limit bounds

- `/v1/news/search?limit=` — min `5`, max `50`
- `/v1/briefing?limit=` — min `5`, max `30`

## News Item Fields

Each returned news item includes:

- `image_url` — explicit image URL when available, otherwise `null`
- `thumbnail_url` — alias of `image_url` for UI components
- `focus_score` — normalized `0..1` score derived from relevance, recency, and source reliability

## Briefing Gates

Applied to `/v1/briefing` and `/v1/briefing/agent`:

- **Source quality gate:** removes items with `reliability_score < BRIEFING_SOURCE_MIN_RELIABILITY`
- **Bias diversity gate:** guarantees at least one item per configured target label when available
- **Strict diversity mode** (`BRIEFING_BIAS_STRICT=true`): returns `status: "degraded"` with diagnostic metadata when diversity targets are unmet

## Examples

### Health check

```bash
curl -sS http://localhost:8090/healthz
```

### Authenticated briefing

```bash
curl -sS "http://localhost:8090/v1/briefing?format=digest&limit=6" \
  -H "Authorization: Bearer dev-newsintel-key"
```

### Trigger sync

```bash
curl -X POST http://localhost:8090/v1/hooks/trigger-sync \
  -H "Authorization: Bearer <api_key>" \
  -H "Content-Type: application/json" \
  -d '{"mode":"manual","force":true,"reason":"manual refresh"}'
```
