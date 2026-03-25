# Sync Failure Rate Spike

## Alert

- **Alert name:** `NewsintelSyncFailureRateHigh`
- **Severity:** warning
- **Firing condition:** `sum(rate(sync_failures_total[5m])) > 0.05` for 10m
- **Primary signal source:** Prometheus (`sync_failures_total`), worker logs

## Impact

- **User-facing impact:** stale or incomplete news/briefing updates
- **Data risk:** delayed ingestion and possible retry storms
- **Business impact:** reduced trust in freshness and briefing quality

## Triage Checklist

1. Confirm the alert in Prometheus and note affected environment/workspace volume.
2. Check PostgreSQL connectivity and latency (`/healthz`, DB dashboards, connection errors in logs).
3. Check Redis connectivity and queue depth/backlog (PG Boss queue metrics + worker lag).
4. Verify X API credentials/token validity and provider-side error rates (`401/403/429/5xx`).
5. Inspect worker logs for repeating failure signatures (timeouts, auth errors, malformed payloads).

## Mitigation Steps

1. Restart sync workers/pods to clear transient stuck consumers.
2. If DB/Redis is degraded, recover dependency first (failover/restart) before re-enabling full worker throughput.
3. Temporarily reduce or pause scheduler-driven sync jobs to stop backlog growth while dependencies recover.
4. Re-run a controlled sync sample to confirm success before returning to normal cadence.

## Escalation

- Escalate after 30 minutes if failure rate remains above threshold.
- Escalate immediately if backlog keeps increasing or data freshness SLO is breached.
- Follow contacts/escalation ladder in [`docs/ON_CALL.md`](../ON_CALL.md).

## Resolution Verification

1. `NewsintelSyncFailureRateHigh` is cleared for at least 15 minutes.
2. Queue backlog trends down and stabilizes.
3. Worker logs show successful sync completions without repeating errors.
4. Freshness metrics return to normal operating range.

## References

- [`docs/operations.md`](../operations.md)
- [`docs/observability.md`](../observability.md)
- [`docs/incident-response.md`](../incident-response.md)
