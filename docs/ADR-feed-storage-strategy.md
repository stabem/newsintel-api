# ADR — Feed Storage Strategy for Infinite Timeline (Issue #83)

## Status
Accepted (2026-03-10)

## Context
The portal needs an infinite social-like timeline. Live fetch sources (RSS/X/external providers) are bursty; pages can run out quickly. We need reliable historical backfill while still surfacing fresh items organically.

## Decision
Keep **Postgres** as primary storage for feed timeline in this phase, and optimize query strategy before introducing a separate NoSQL timeline store.

## Why Postgres now
- Already in production with `news_items` and write path (`persistNewsItems`).
- Strong ordering/filter semantics for country/lang/topics/history.
- Lower operational complexity than adding a second data system right now.
- Faster to ship and validate for current scale.

## Trade-offs
### Pros
- Single source of truth.
- No cross-store consistency problem.
- Easier rollback/maintenance.

### Cons
- Requires careful indexing for deep timeline reads.
- Potentially higher cost at large feed scale compared with purpose-built timeline KV/NoSQL.

## Near-term implementation plan
1. Keep writing all ingested items to `news_items`.
2. For `/news/search`, use live ranking first, then historical backfill from DB when page underflows.
3. If filtered backfill underflows, widen to broader historical pool (organic continuity).
4. Track metrics: page depth served, fallback hit rate, P95 latency.

## Trigger to revisit NoSQL
Move to hybrid timeline cache/NoSQL if any of the following are sustained:
- P95 `/news/search` latency > 800ms at target traffic,
- frequent deep-page underflow despite broad backfill,
- query cost growth disproportional to traffic.

At that point, add a precomputed timeline materialization layer (fan-out/read-optimized) while keeping Postgres as canonical store.
