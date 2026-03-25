# Changelog

All notable changes to this project will be documented in this file.

This project follows a simplified [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) format and [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- _None yet._

### Changed
- _None yet._

### Fixed
- _None yet._

### Deprecated
- _None yet._

### Removed
- _None yet._

### Security
- _None yet._

## [0.1.0] - 2026-03-10

### Added
- Initial open-source baseline for NewsIntel API.
- Fastify + TypeScript API with multi-workspace API-key authentication.
- Briefing endpoints (`/briefing`, `/briefing/agent`) with ranking/gating.
- Profile sync workflows (`manual`, `x-browser`, `x-api`) with async queue support.
- Operational endpoints and initial observability (`/healthz`, `/readyz`, `/metrics`, `/ops/status`).
- Docker, migrations, tests, and contributor onboarding documentation.

---

## Entry convention per release

Each release section should:
1. Use heading format: `## [X.Y.Z] - YYYY-MM-DD`.
2. Group entries under standardized categories:
   - `Added`, `Changed`, `Fixed`, `Deprecated`, `Removed`, `Security`.
3. Describe user-visible impact first (API behavior, auth/header expectations, operational impact).
4. Reference issues/PRs when available (e.g., `(#28)`, `(PR #54)`).
5. Keep internal-only refactors out unless they affect users/operators.
6. Include an `Upgrade Notes` subsection whenever a release contains breaking changes.

For release steps and version bump criteria, see [`docs/RELEASE_POLICY.md`](./docs/RELEASE_POLICY.md).
