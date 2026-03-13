# Incident Response Runbook

This runbook defines how to respond to production incidents for self-hosted NewsIntel API deployments.

## Lifecycle

All incidents follow:

1. **Detection**
2. **Triage**
3. **Mitigation**
4. **Resolution**
5. **Post-mortem**

## Severity Levels

### SEV1 — Critical outage

Criteria (any):
- API unavailable for most users/workspaces
- Data loss or active security impact
- Core authenticated flows fully down for >10 minutes

Targets:
- Initial acknowledgment: **5 minutes**
- Updates: every **15 minutes**

### SEV2 — Major degradation

Criteria (any):
- Significant error-rate increase or latency impact
- Partial outage of key endpoints/features
- Queue/sync pipeline severely delayed

Targets:
- Initial acknowledgment: **15 minutes**
- Updates: every **30 minutes**

### SEV3 — Minor issue

Criteria (any):
- Limited user impact or workaround available
- Non-critical component instability
- Documentation/configuration issue with low operational risk

Targets:
- Initial acknowledgment: **60 minutes**
- Updates: on milestone changes

## Escalation Matrix

Define and maintain an on-call contact list in your internal ops system.

Minimum roles:
- **Incident Commander (IC):** owns coordination and timeline
- **Ops Lead:** infra/runtime actions (DB, Redis, containers)
- **Application Lead:** API behavior, code-level mitigations
- **Communications Lead:** external/internal status updates

Escalation rules:
- SEV1: page IC + Ops + App immediately
- SEV2: notify IC + responsible service owner
- SEV3: assign during business hours unless trend worsens

If SEV2 lasts >60 minutes, escalate to SEV1 process.

## Detection Sources

Use available telemetry:
- `GET /healthz` (liveness)
- `GET /readyz` (dependencies readiness)
- `GET /metrics` (Prometheus)
- Sentry alerts (if `SENTRY_DSN` enabled)
- `GET /v1/ops/status` (authenticated operational snapshot)

## Triage Checklist

- [ ] Declare severity (SEV1/SEV2/SEV3)
- [ ] Open incident channel/ticket and assign IC
- [ ] Capture start time and suspected blast radius
- [ ] Verify impact using live checks (`/readyz`, key API endpoints)
- [ ] Identify likely failing component: API, Postgres, Redis, queue, external provider

## Mitigation Playbooks (Quick Actions)

### API unhealthy
- Roll back to last known good release if a recent deploy caused regression
- Restart API container/process
- Check env/config drift (`.env`, secrets, key vars)

### PostgreSQL issues
- Check connectivity, disk, locks, replication/backup status
- If corruption/data-loss suspected, follow [Backup & DR guide](./backup-recovery.md)

### Redis issues
- Restart Redis and API workers
- Accept temporary cache cold-start penalties

### Queue/sync issues
- Check pg-boss tables and worker logs
- Pause/reduce noisy jobs if needed
- Resume gradually while observing error rate

## Communication Templates

### Initial status update

```text
[Incident] SEV{1|2|3} — <short title>
Start: <UTC timestamp>
Impact: <who/what is affected>
Current status: Investigating
Next update: <UTC timestamp>
```

### Mitigation update

```text
[Incident Update] SEV{1|2|3} — <short title>
What changed: <mitigation applied>
Current impact: <improving/stable/degraded>
ETA to next milestone: <estimate or unknown>
Next update: <UTC timestamp>
```

### Resolution notice

```text
[Resolved] SEV{1|2|3} — <short title>
Resolved at: <UTC timestamp>
Root cause (initial): <short summary>
User impact window: <start-end UTC>
Follow-up: Post-mortem will be published by <date/time>
```

## Post-Mortem Template

Publish within 3 business days for SEV1/SEV2.

```markdown
# Post-Mortem: <incident title>
- Severity: SEV1|SEV2|SEV3
- Incident window (UTC): <start> to <end>
- Incident commander: <name>

## Summary
<1-2 paragraphs>

## Impact
- Affected users/workspaces:
- Affected endpoints/features:
- Data integrity impact:

## Timeline (UTC)
- HH:MM — detection
- HH:MM — triage decision
- HH:MM — mitigation steps
- HH:MM — resolution

## Root Cause
<technical root cause>

## Contributing Factors
- <factor 1>
- <factor 2>

## What Worked
- <item>

## What Didn’t
- <item>

## Action Items
- [ ] <owner> — <task> — <due date>
- [ ] <owner> — <task> — <due date>
```

## Related Runbooks

- [Backup & Disaster Recovery](./backup-recovery.md)
- [Observability](./observability.md)
- [Operations Guide](./operations.md)
