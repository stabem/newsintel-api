# Health Check Failing

## Alert

- **Alert name:** `NewsintelHealthCheckFailing`
- **Severity:** critical
- **Firing condition:** `up{job="newsintel-api"} == 0` for 5m
- **Primary signal source:** Prometheus target availability (`up`)

## Impact

- **User-facing impact:** potential API outage or severe degradation
- **Data risk:** scheduler/worker interruptions can delay processing
- **Business impact:** immediate availability incident (SLO burn)

## Triage Checklist

1. Confirm scrape failure is not a Prometheus/network false positive (target endpoint reachable from multiple vantage points).
2. Check API container/process state and recent restarts/crash loops.
3. Test dependency health individually: PostgreSQL, Redis, queue broker, and outbound DNS/network.
4. Inspect application logs around startup/readiness failures.
5. Check host/container resource limits (CPU throttling, OOM, file descriptors).

## Mitigation Steps

1. Restart failed API instance(s) and confirm readiness endpoint responds.
2. Recover failing dependency (DB/Redis/network) before scaling API traffic.
3. If instability persists, fail over to healthy instance/zone and keep degraded mode communication active.
4. Roll back recent deploy/config if incident started right after a change.

## Escalation

- Escalate immediately to primary on-call due to critical severity.
- Escalate to platform/infra owner if root cause points to networking or host resource exhaustion.
- Use escalation matrix in [`docs/ON_CALL.md`](../ON_CALL.md).

## Resolution Verification

1. `up{job="newsintel-api"}` is `1` across all expected targets.
2. `/healthz` and `/readyz` checks succeed consistently.
3. Error rate and restart rate return to baseline.
4. Incident communication updated with recovery confirmation.

## References

- [`docs/operations.md`](../operations.md)
- [`docs/incident-response.md`](../incident-response.md)
- [`docs/backup-recovery.md`](../backup-recovery.md)
