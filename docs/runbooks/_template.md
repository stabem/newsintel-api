# <Runbook Title>

## Alert

- **Alert name:** `<PrometheusAlertName>`
- **Severity:** `<info|warning|critical>`
- **Firing condition:** `<PromQL expression + for window>`
- **Primary signal source:** `<Prometheus | Sentry | logs>`

## Impact

- **User-facing impact:** `<none|partial degradation|hard outage>`
- **Data risk:** `<none|delayed processing|possible loss>`
- **Business impact:** `<brief description>`

## Triage Checklist

1. Confirm alert is active in Alertmanager/Prometheus and identify impacted environment(s).
2. Check correlated signals (logs, Sentry, DB/Redis/queue metrics).
3. Verify recent deploy/config/secret rotations that may explain the regression.
4. Identify blast radius (single worker, single AZ/node, or global).

## Mitigation Steps

1. Apply the least risky immediate mitigation to reduce user impact.
2. Stabilize dependencies (DB, Redis, queue, external provider).
3. Disable/slow non-critical background jobs if needed to recover headroom.
4. Record temporary changes for rollback after full resolution.

## Escalation

- Escalate to on-call owner when incident is unresolved after **15 minutes** (critical) or **30 minutes** (warning).
- Escalate immediately if there is potential data loss, security risk, or sustained customer outage.
- Follow escalation contacts and communication process in [`docs/ON_CALL.md`](../ON_CALL.md).

## Resolution Verification

1. Alert clears for at least one full evaluation window.
2. Key SLIs return to normal range.
3. Backlog/error trends are stable or decreasing.
4. Incident timeline and actions are documented for post-incident review.

## References

- [`docs/incident-response.md`](../incident-response.md)
- [`docs/operations.md`](../operations.md)
- [`docs/observability.md`](../observability.md)
