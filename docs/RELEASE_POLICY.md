# Versioning and Release Policy

This document defines how NewsIntel API versions are assigned and how releases are prepared.

## 1) Semantic Versioning policy

NewsIntel API uses `MAJOR.MINOR.PATCH`.

Current project stage is `0.x` (`0.1.0` as of this policy), so behavior can still evolve quickly. We still apply SemVer rules explicitly to set clear expectations for users.

### MAJOR (`X.0.0`)
For `>=1.0.0`, use a MAJOR bump for any **breaking change** to public contracts, including:
- API request/response incompatibilities (field removals/renames, required input changes, status-code contract changes).
- Auth/header contract changes (`Authorization`, `x-workspace-id`, `x-ops-admin-key`) that break existing clients.
- Backward-incompatible operational behavior that operators depend on (env/config semantics, queue/scheduler execution contracts, readiness/health behavior).

### MINOR (`0.Y.0` or `1.Y.0+`)
Use a MINOR bump for **backward-compatible** additions/improvements:
- New endpoints or optional parameters.
- New optional response fields.
- New integrations/features that do not break existing consumers.
- Performance/observability improvements with stable contracts.

### PATCH (`0.Y.Z` or `1.Y.Z+`)
Use a PATCH bump for **backward-compatible fixes**:
- Bug fixes that preserve current API contracts.
- Security patches without contract changes.
- Documentation-only corrections (when a release is still needed).

## 2) Compatibility expectations in current stage (`0.x`)

SemVer allows faster evolution before `1.0.0`, but this repository applies explicit compatibility rules:

1. Breaking changes are allowed only in `0.Y.0` releases (MINOR during `0.x`), never in PATCH.
2. PATCH (`0.Y.Z`) must remain backward-compatible for API contracts, auth/header usage, and documented operational behavior.
3. Any breaking change must be explicitly documented in:
   - `CHANGELOG.md` (release entry)
   - PR description
   - migration/upgrade notes in README/docs when needed.
4. Deprecations should be announced before removals whenever feasible.
5. Promote to `1.0.0` once core API/auth/operational contracts are considered stable.

## 3) Changelog policy

`CHANGELOG.md` is the source of truth for release notes.

Required format per release:
- Header: `## [X.Y.Z] - YYYY-MM-DD`
- Sections (when applicable): `Added`, `Changed`, `Fixed`, `Deprecated`, `Removed`, `Security`
- Entries must focus on user/operator impact and include PR/issue references when possible.

## 4) Release checklist (aligned with current PR/CI flow)

All releases must follow the repository quality gates and PR-first workflow.

### A. Prepare release candidate
1. Ensure all scoped PRs are merged into default branch with green CI.
2. Update `CHANGELOG.md`:
   - Move relevant items from `Unreleased` to the new version section.
   - Add release date.
3. Confirm version bump in `package.json` matches SemVer rules above.

### B. Validate before tagging
Run mandatory checks locally (or equivalent in CI):

```bash
npm run typecheck
npm test
npm run build
```

If OpenAPI changed intentionally, also validate/update snapshot:

```bash
npm run test:openapi-snapshot
# or
npm run test:openapi-snapshot:update
```

### C. Create release PR
1. Open a dedicated release PR (`chore(release): vX.Y.Z`).
2. Include in PR description:
   - version rationale (MAJOR/MINOR/PATCH)
   - compatibility notes
   - validation command evidence
   - linked issues/PRs.
3. Merge only after required checks/reviews are green.

### D. Tag and publish release notes
1. Create git tag: `vX.Y.Z` on the merge commit.
2. Create GitHub Release using the exact `CHANGELOG.md` section.
3. If release includes breaking changes, include a clear **Upgrade Notes** subsection.

## 5) Hotfix process

For urgent production fixes:
1. Branch from latest stable tag/default branch.
2. Apply minimal scoped fix.
3. Run mandatory validations (`typecheck`, `test`, `build`).
4. Release as PATCH unless contract break is unavoidable.
5. Backport notes/changelog entries if parallel release lines exist.
