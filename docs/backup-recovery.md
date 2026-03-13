# Backup & Disaster Recovery Guide

This runbook is for self-hosted operators running NewsIntel API in production.

## Scope

- **PostgreSQL** is the source of truth (news, profiles, feedback, OAuth, queue metadata).
- **Redis** is treated as ephemeral cache/state and can be rebuilt.
- **pg-boss jobs** use PostgreSQL tables; queue durability depends on PostgreSQL backup quality.

## Recommended Targets (SLOs)

Set explicit objectives before an incident:

- **RPO (Recovery Point Objective):** 15 minutes (max acceptable data loss)
- **RTO (Recovery Time Objective):** 60 minutes (max acceptable restore time)

If your business tolerance is stricter, increase backup frequency and rehearse restores more often.

## PostgreSQL Backup Strategy

Use both logical backups and WAL archiving for point-in-time recovery (PITR).

### 1) Logical backup (`pg_dump`) — daily

Create a compressed custom-format dump:

```bash
PGPASSWORD="$POSTGRES_PASSWORD" pg_dump \
  -h "$POSTGRES_HOST" \
  -p "${POSTGRES_PORT:-5432}" \
  -U "$POSTGRES_USER" \
  -d "$POSTGRES_DB" \
  -Fc \
  -f "/backups/newsintel/newsintel-$(date +%F-%H%M).dump"
```

Recommended retention:
- Keep **7 daily** backups
- Keep **4 weekly** backups
- Store encrypted backup copies off-host (object storage / secondary region)

### 2) WAL archiving — continuous

Enable WAL archiving in PostgreSQL:

```conf
wal_level = replica
archive_mode = on
archive_command = 'test ! -f /backups/wal/%f && cp %p /backups/wal/%f'
archive_timeout = 60s
```

Recommended retention:
- Keep WAL files for at least your target restore window (minimum 7 days)
- Mirror WAL archive off-host when possible

### 3) Automation schedule

- Run full logical backup once per day (e.g., `03:00 UTC`)
- Verify backup integrity after each run (`pg_restore --list`)
- Alert on backup failure immediately

## Restore Procedure (PostgreSQL)

> Practice this in staging at least monthly.

### A) Restore from latest logical backup (fastest common path)

1. Stop API writes (maintenance mode or stop API container).
2. Create clean target database.
3. Restore dump:

```bash
PGPASSWORD="$POSTGRES_PASSWORD" pg_restore \
  -h "$POSTGRES_HOST" \
  -p "${POSTGRES_PORT:-5432}" \
  -U "$POSTGRES_USER" \
  -d "$POSTGRES_DB" \
  --clean --if-exists --no-owner \
  "/backups/newsintel/<backup-file>.dump"
```

4. Run migrations to ensure schema is current:

```bash
npm run migrate:up
```

5. Start API and validate:

```bash
curl -sS http://localhost:8090/readyz
curl -sS -H "Authorization: Bearer <API_KEY>" \
  "http://localhost:8090/v1/briefing?format=digest&limit=1"
```

### B) Point-in-time recovery (PITR)

Use this when you must recover to a timestamp before bad writes/deletes.

1. Restore base backup to a new PostgreSQL data directory.
2. Configure recovery target time in `postgresql.auto.conf`:

```conf
restore_command = 'cp /backups/wal/%f %p'
recovery_target_time = '2026-03-13 10:30:00+00'
recovery_target_action = 'promote'
```

3. Start PostgreSQL and validate data at target time.
4. Repoint API to recovered instance and run smoke checks.

## Redis Recovery

Redis is not the system of record for NewsIntel.

Recovery steps:
1. Recreate Redis instance (or flush and restart).
2. Restart API workers/services.
3. Confirm readiness (`/readyz`) and queue processing.

Expected impact: temporary cache misses and short-lived latency increase while caches warm.

## pg-boss Queue Recovery Notes

- pg-boss metadata/jobs are persisted in PostgreSQL.
- After DB restore, pending/retry jobs may replay.
- Validate queue health via `/ops/status` and application logs.
- If duplicate side effects are possible in downstream integrations, process replay carefully and monitor idempotency.

## Backup Verification Checklist

Run at least monthly:

- [ ] Restore latest backup in staging
- [ ] Confirm API readiness and authenticated `/v1/briefing` response
- [ ] Confirm queue processing resumes
- [ ] Record actual RTO and estimated RPO
- [ ] Fix drift between documented and real restore steps

## Incident Linkage

For incident handling flow (detection → triage → mitigation → resolution → post-mortem), see [Incident Response Runbook](./incident-response.md).
