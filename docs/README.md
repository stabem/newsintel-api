# Documentation Index

> NewsIntel documentation is written for an **integration-first hosted API** model; self-host guides are provided for advanced operators.

## Architecture

- [**Architecture Guide**](./architecture.md) — system overview, runtime components, data flow, contributor onboarding
- [**ADR: Feed Storage Strategy**](./ADR-feed-storage-strategy.md) — architecture decision record for news item storage

## API

- [**API Reference**](./api-reference.md) — endpoints, query parameters, response fields, examples
- [**Configuration Reference**](./configuration.md) — environment variables, scheduler, OAuth, security settings

## Operations

- [**Operations Guide**](./operations.md) — Docker usage, container hardening, troubleshooting
- [**Observability**](./observability.md) — metrics, logging, error tracking, health checks
- [**SLO & Operational Contract**](./SLO.md) — formal SLO/SLI targets, error budgets, and adopter responsibilities
- [**Backup & Disaster Recovery**](./backup-recovery.md) — PostgreSQL backups, PITR, restore checklist, queue/cache recovery
- [**Incident Response Runbook**](./incident-response.md) — severity model, escalation, comms templates, post-mortem process
- [**On-Call Escalation Policy**](./ON_CALL.md) — escalation windows, handoff rules, communication cadence
- [**Runbooks**](./runbooks/) — alert-by-alert triage and mitigation guides
- [**Web Portal**](./portal.md) — self-serve portal, dashboard, OAuth onboarding flow

## Governance

- [**Release Policy**](./RELEASE_POLICY.md) — versioning, compatibility, release checklist
- [**Open Source Roadmap**](./OPEN_SOURCE_ROADMAP.md) — planned features and improvements

## Root-Level Docs

These standard OSS files live at the repository root:

- [`README.md`](../README.md) — project overview and quickstart
- [`CONTRIBUTING.md`](../CONTRIBUTING.md) — contributor guide, PR checklist, test matrix
- [`SECURITY.md`](../SECURITY.md) — vulnerability reporting, security baseline, credential rotation
- [`CODE_OF_CONDUCT.md`](../CODE_OF_CONDUCT.md) — community standards
- [`CHANGELOG.md`](../CHANGELOG.md) — release history
- [`LICENSE`](../LICENSE) — ISC license
