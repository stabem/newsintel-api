# Briefing Latency High

## Alert

- **Alert name:** `NewsintelBriefingP95High`
- **Severity:** warning
- **Firing condition:** `histogram_quantile(0.95, sum(rate(briefing_latency_seconds_bucket[5m])) by (le)) > 2` for 10m
- **Primary signal source:** Prometheus latency histogram, provider latency telemetry

## Impact

- **User-facing impact:** slow briefing responses and potential request timeouts
- **Data risk:** no direct loss, but increased timeout/retry pressure
- **Business impact:** degraded UX and lower perceived reliability

## Triage Checklist

1. Confirm p95/p99 increase and determine if degradation is global or workspace-specific.
2. Check cache hit ratio (`briefing_cache_hit_ratio`) and Redis health/latency.
3. Check external provider response times and error rates.
4. Review DB query latency/slow query logs for briefing-related queries.
5. Check recent deploys/config changes (cache TTL, provider routing, query changes).

## Mitigation Steps

1. Warm critical cache keys and increase cache utilization for hot paths.
2. Restore Redis health (connection pool, memory pressure, restart/failover if required).
3. Temporarily reduce expensive request patterns (large windows/heavy enrichments) if allowed by policy.
4. If provider is degraded, shift to fallback provider/path and communicate degraded mode.

## Escalation

- Escalate after 30 minutes if p95 remains above SLO threshold.
- Escalate immediately if latency spike leads to widespread request failures.
- Follow on-call escalation in [`docs/ON_CALL.md`](../ON_CALL.md).

## Resolution Verification

1. `NewsintelBriefingP95High` clears and remains stable for at least 15 minutes.
2. Cache hit ratio recovers to baseline.
3. Provider and DB latencies return to normal ranges.
4. Error rate does not increase after mitigations are rolled back.

## References

- [`docs/SLO.md`](../SLO.md)
- [`docs/observability.md`](../observability.md)
- [`docs/operations.md`](../operations.md)
