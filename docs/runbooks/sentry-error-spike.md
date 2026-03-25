# Sentry Error Spike

## Alert

- **Alert name:** `NewsintelSentryErrorSpike` (Sentry alert rule)
- **Severity:** warning or critical (depends on volume and affected endpoints)
- **Firing condition:** sudden increase in new/regressed error groups over baseline
- **Primary signal source:** Sentry alerting + error dashboard

## Impact

- **User-facing impact:** depends on failing path (can range from minor to outage)
- **Data risk:** possible partial processing failures depending on error class
- **Business impact:** reliability/reputation risk and potential SLO burn

## Triage Checklist

1. Open Sentry alert and identify top new/regressed issue groups.
2. Correlate with deploy timeline, feature flags, and config changes.
3. Identify affected endpoints/jobs/workspaces and quantify blast radius.
4. Check if errors are transient dependency failures vs deterministic code regressions.
5. Validate whether sensitive errors are scrubbed as expected.

## Mitigation Steps

1. Apply immediate safe mitigation (disable risky path/feature flag, reduce traffic to failing job).
2. If regression from latest release is confirmed, roll back to last known good version.
3. If rollback is not possible, deploy focused hotfix for highest-impact error group.
4. Keep monitoring error trend post-mitigation to ensure sustained recovery.

## Escalation

- Escalate immediately when critical user paths are affected or error spike is sustained >15 minutes.
- Escalate to incident commander if multiple services are impacted.
- Follow communication/escalation in [`docs/ON_CALL.md`](../ON_CALL.md).

## Resolution Verification

1. Sentry alert resolves and error volume returns near baseline.
2. No new high-severity regressions appear after mitigation.
3. Affected user flow/job succeeds in manual smoke checks.
4. Post-incident action items are logged.

## References

- [`docs/incident-response.md`](../incident-response.md)
- [`docs/observability.md`](../observability.md)
- [`SECURITY.md`](../../SECURITY.md)
