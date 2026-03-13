# On-Call Escalation Policy

This policy complements the incident process in [`docs/incident-response.md`](./incident-response.md) and alert-specific runbooks in [`docs/runbooks/`](./runbooks/).

## Escalation windows

- **Critical alerts:** page immediately, escalate if unresolved after 15 minutes.
- **Warning alerts:** notify primary on-call, escalate if unresolved after 30 minutes.
- **Info alerts:** track in queue; escalate if persistent > 2 hours or if user impact appears.

## Escalation ladder

1. **Primary on-call engineer** (service owner for current week)
2. **Secondary on-call engineer**
3. **Incident commander** (for cross-service incidents)
4. **Product/stakeholder channel** when customer impact is confirmed

## Communication rules

1. Open an incident channel/thread as soon as severity is at least warning with customer impact.
2. Publish updates every 15 minutes (critical) or 30 minutes (warning).
3. Include: current impact, mitigation in progress, ETA/next checkpoint, and blockers.

## Handoff requirements

- If escalation occurs, handoff must include:
  - current hypothesis and evidence
  - actions already attempted
  - temporary mitigations currently active
  - explicit next step owner

## Closure checklist

1. Confirm runbook verification steps completed.
2. Communicate recovery in incident channel.
3. Schedule post-incident review if severity was critical or lasted > 30 minutes.
4. Create follow-up issues for structural fixes.
