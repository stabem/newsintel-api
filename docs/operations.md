# Operations Guide

## Docker Usage

### Run Full Stack

```bash
docker compose up --build
```

Services:
- **API:** `http://localhost:8090`
- **Postgres:** `localhost:5436` (container `5432`)
- **Redis:** `localhost:6386` (container `6379`)

Optional monitoring profile:

```bash
docker compose --profile monitoring up -d
```

- **Prometheus:** `http://localhost:9090`
- **Alertmanager:** `http://localhost:9093`

### Apply Migrations in Compose

```bash
docker compose exec newsintel-api npm run migrate:up
```

### Build/Run Image Manually

```bash
docker build -t newsintel-api .
docker run --rm -p 8090:8090 --env-file .env newsintel-api
```

### Container Hardening Baseline

The runtime image runs as a non-root user (`node`) by default, and `docker-compose.yml` enables the baseline hardening flags (`no-new-privileges`, `cap_drop: [ALL]`, `read_only`, `tmpfs /tmp`).

Practical baseline for deployment:

- Keep `NODE_ENV=production` and avoid mounting the source tree as writable.
- Run with a read-only root filesystem when possible.
- Drop Linux capabilities and set `no-new-privileges`.
- Keep secrets in environment/secret managers, never hardcoded in image layers.

Example hardened run:

```bash
docker run --rm -p 8090:8090 \
  --env-file .env \
  --read-only \
  --tmpfs /tmp:rw,noexec,nosuid,size=64m \
  --cap-drop ALL \
  --security-opt no-new-privileges:true \
  newsintel-api
```

## VPS + Tunnel Deployment

For VPS deployment with Cloudflare Tunnel and custom domain, see [`RUNBOOK_VPS_TUNNEL.md`](./RUNBOOK_VPS_TUNNEL.md) (if available).

## Troubleshooting

### `401 unauthorized` on protected endpoints

- Verify `Authorization: Bearer <key>` is present.
- Valid keys: `API_KEYS` (global), `WORKSPACE_API_KEYS` for the selected `x-workspace-id`, or active dynamic keys via `POST /keys`.
- If using `x-workspace-id`, ensure the key scope matches.

### `403` on `GET /ops/status`

- Ensure `OPS_ADMIN_KEY` is configured in server env.
- Send `x-ops-admin-key` header matching `OPS_ADMIN_KEY`.

### `DATABASE_URL is not configured` / persistence disabled

- Set `DATABASE_URL` and run `npm run migrate:up`.

### `REDIS_URL is not configured` / cache unavailable

- Set `REDIS_URL`; API still works with best-effort cache fallback.

### Auth degraded mode (dynamic API keys fail-safe)

When database access for dynamic API keys fails, the API enters **auth degraded fail-safe mode**:

- Metric `auth_degraded_mode` switches to `1`
- A security event is logged at `error` level
- One Sentry event is emitted on transition to degraded mode
- Dynamic API key bearer auth returns `503` with `auth_degraded_fail_safe`

Operator actions:
1. Check Postgres connectivity and credentials (`DATABASE_URL`, TLS, network reachability).
2. Verify migration/table state for `dynamic_api_keys`.
3. Confirm metric returns to `auth_degraded_mode 0` after recovery.
4. Review Sentry/security logs around first transition timestamp for root cause.

### No external news fetched in local/test runs

- Check `NEWSINTEL_DISABLE_REMOTE_FETCH` (tests intentionally force this to `true`).

### Queue appears inactive

- Ensure Postgres is reachable; queue uses pg-boss on PostgreSQL.

### Guardian results missing

- Set `GUARDIAN_API_KEY`.
