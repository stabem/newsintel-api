# Security Policy

## Supported versions

This project is pre-1.0 and only the latest `main` is supported.

## Reporting a vulnerability

Please do **not** open a public issue for security vulnerabilities.

Use [GitHub's private vulnerability reporting](https://github.com/stabem/newsintel-api/security/advisories/new) to report privately. Include:
- vulnerability description
- reproduction steps
- potential impact
- suggested fix (if available)

We will acknowledge receipt as soon as possible and aim to provide a remediation timeline after triage.

## Security baseline

- Runtime container runs as non-root user (`node`) by default.
- API keys are required in non-test environments.
- `TOKEN_ENCRYPTION_SECRET` is required in non-test environments (fail-closed startup).
- X.com OAuth access/refresh tokens are encrypted at rest using AES-256-GCM-derived key material.
- OAuth callback enforces `state` validation (anti-CSRF) and short-lived pending state TTL.
- `GET /ops/status` requires both bearer auth and `x-ops-admin-key` matching `OPS_ADMIN_KEY`.
- If `OPS_ADMIN_KEY` is not configured, `/ops/status` is fail-closed (explicitly denied).
- Authentication never bypasses due to `NEWSINTEL_DISABLE_REMOTE_FETCH`.
- Use strong random keys and rotate secrets regularly.
- Prefer hardened container runtime flags in production (`--read-only`, `--cap-drop ALL`, `--security-opt no-new-privileges:true`).
