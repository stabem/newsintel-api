# Operations Guide

## Docker Usage

### Safe baseline (default compose)

```bash
docker compose up --build
```

The primary `docker-compose.yml` is intentionally **safe-by-default**:
- no weak built-in Postgres password
- no built-in Grafana `admin/admin`
- no published Postgres/Redis ports

You must provide real values for required secrets/env vars (for example via `.env`).

Services exposed by default:
- **API:** `http://localhost:8090`

Optional monitoring profile:

```bash
docker compose --profile monitoring up -d
```

- **Prometheus:** `http://localhost:9090`
- **Alertmanager:** `http://localhost:9093`

### Local development convenience overlay

For local development, use the explicit dev overlay:

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d postgres redis
```

Or the full local stack:

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build -d
```

The dev overlay restores convenience defaults only for local use:
- published Postgres port `5436`
- published Redis port `6386`
- dev Postgres password fallback (`newsintel`)
- Grafana `admin/admin` fallback for local monitoring only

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

VPS + tunnel deployment guidance is not yet published in this repository. Until a dedicated runbook lands, prefer the Docker/operations guidance in this document and your own infrastructure runbook.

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

## pg-boss Retention, Failed Jobs, and Recovery

### Current behavior in this codebase

- Queue bootstrap lives in `src/jobs/queue.ts` and currently initializes pg-boss with `connectionString` only.
- Scheduler retry/exhaustion logic lives in `src/jobs/scheduler.ts` (`status=attempt|failed|retrying|success|exhausted`), and exhausted attempts are captured to Sentry.
- There is no dedicated application-level DLQ queue name configured in code today.

Because retention/archive options are not explicitly set in `queue.ts`, effective retention follows pg-boss defaults for the installed version (`pg-boss` in `package.json`).

### Operator investigation (failed/exhausted jobs)

Use PostgreSQL to inspect failed jobs and recent outcomes:

```sql
-- failed jobs (candidate manual recovery set)
select id, name, state, retrycount, startedon, completedon, output
from pgboss.job
where state = 'failed'
order by completedon desc
limit 100;

-- recent terminal jobs (completed + failed)
select id, name, state, createdon, completedon
from pgboss.job
where state in ('completed', 'failed')
order by completedon desc
limit 100;
```

If the incident involves profile sync, correlate with app-level tracking in `profile_sync_jobs` (see `src/lib/profileSyncJobs.ts`).

### Recovery playbook (manual replay after root-cause fix)

1. **Fix root cause first** (credentials, network, provider outage, schema mismatch, etc.).
2. **Identify replay scope** with the failed-job query above (`name`, payload context, time window).
3. **Replay via supported API path** (recommended): trigger a new sync using the normal endpoint (`POST /v1/profile/sync`) so a fresh `profile.sync` job is enqueued via `enqueueProfileSync`.
4. **Observe execution** in logs/metrics (`worker` + `scheduler` components) and confirm terminal success.
5. **Document incident linkage** in the incident runbook if this was customer-impacting.

### DLQ handling stance

- Operationally, treat `pgboss.job state='failed'` as the DLQ surface for investigation/replay.
- Keep replay actions idempotent and bounded to a known incident window.
- For larger recoveries, replay in batches and monitor Postgres + downstream rate limits.

### Retention policy adjustments

When changing retention/archive policy, make it explicit in `src/jobs/queue.ts` and release through normal PR flow.

Recommended change-management checklist:

- Decide retention targets (e.g., short completion retention, longer failed-job retention for forensics).
- Apply pg-boss retention options in queue bootstrap.
- Validate behavior in staging by forcing retries/exhaustion.
- Re-check table growth and update this runbook with chosen values.

### Guardian results missing

- Set `GUARDIAN_API_KEY`.
