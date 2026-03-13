# Service Level Objectives (SLO) & Operational Contract

**Version:** 1.0  
**Status:** Active  
**Applies to:** All NewsIntel API deployments (self-hosted and managed)  
**Last updated:** 2026-03-13

This document defines the formal reliability and performance targets for NewsIntel API adopters.

## Scope and measurement model

- **Measurement window:** 30-day rolling window (unless stated otherwise).
- **Source of truth:** Prometheus metrics scraped from `GET /metrics`.
- **Evaluation interval:** 5 minutes.
- **SLO compliance:** An SLO is compliant when the target is met for the current rolling window.

## SLO catalog

| SLO | SLI query (PromQL) | Target (30d) | Error budget |
|---|---|---|---|
| API availability | `avg_over_time(up{job="newsintel-api"}[30d])` | `>= 99.5%` | `0.5%` unavailable time (3h36m / 30d) |
| Briefing latency (p95) | `histogram_quantile(0.95, sum(rate(briefing_latency_seconds_bucket[5m])) by (le))` | `< 2s` | Up to `5%` of observations may exceed 2s |
| Sync reliability | `1 - (sum(rate(sync_failures_total[5m])) / clamp_min(sum(rate(sync_duration_seconds_count[5m])), 1e-9))` | `>= 95%` successful syncs | `5%` failed sync attempts |
| Cache effectiveness | `min_over_time(briefing_cache_hit_ratio[30d])` | `>= 50%` | `50%` miss allowance |

> Notes:
> - `up` requires Prometheus target discovery to be correctly configured.
> - Sync reliability uses `sync_duration_seconds_count` as total sync attempts.

## Error budget policy

When an SLO consumes budget, operators should react based on remaining budget:

- **Healthy (>= 50% budget remaining):** normal operations.
- **At risk (< 50% remaining):** freeze non-critical changes; increase monitoring cadence.
- **Critical (< 25% remaining):** incident process required, assign owner, prioritize remediation.
- **Exhausted (<= 0%):** stop risky changes; run incident response and post-mortem.

## Operator responsibilities (self-hosted)

Adopters running NewsIntel API are responsible for:

1. **Scraping metrics** from all production instances.
2. **Importing and enabling alert rules** from `prometheus/alerts.yml`.
3. **Routing alerts** to on-call/incident channel.
4. **Tracking budget burn** weekly and before releases.
5. **Executing incident runbook** in `docs/incident-response.md` when critical thresholds are breached.

## Starter alerting rules

Starter Prometheus alert rules are versioned in:

- `prometheus/alerts.yml`

These rules cover the SLO domains above:

- availability (`NewsintelHealthCheckFailing`)
- latency (`NewsintelBriefingP95High`)
- sync reliability (`NewsintelSyncFailureRateHigh`)
- cache effectiveness (`NewsintelCacheHitRatioLow`)

## Operational contract for adopters

NewsIntel API maintainers provide:

- stable metric names listed in `docs/observability.md`.
- versioned baseline alert rules (`prometheus/alerts.yml`).
- runbooks and incident guidance (`docs/incident-response.md`, `docs/operations.md`).

Adopters provide:

- infrastructure sizing and capacity management.
- alert routing and on-call execution.
- backup, restore, and disaster-recovery operations.

## Change management

SLO contract changes MUST be:

1. merged via PR,
2. versioned in this file,
3. reflected in alert rules and observability docs when needed.
