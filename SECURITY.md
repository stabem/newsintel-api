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

### Authentication & authorization
- API keys are required in non-test environments (fail-closed startup).
- Static API key comparison uses timing-safe constant-time equality to prevent side-channel attacks.
- Dynamic API keys use scrypt hashing with per-key salt and timing-safe hash comparison.
- `GET /ops/status` requires both bearer auth and `x-ops-admin-key` matching `OPS_ADMIN_KEY`.
- If `OPS_ADMIN_KEY` is not configured, `/ops/status` is fail-closed (explicitly denied).
- Authentication is never bypassed by `NEWSINTEL_DISABLE_REMOTE_FETCH`.

### Encryption
- `TOKEN_ENCRYPTION_SECRET` is required in non-test environments (fail-closed startup).
- X.com OAuth access/refresh tokens are encrypted at rest using AES-256-GCM with random IV per operation.
- Database SSL is supported with full certificate verification enabled by default (`DB_SSL_REJECT_UNAUTHORIZED=true`).

### HTTP security
- CORS is deny-by-default (cross-origin requests blocked unless `CORS_ORIGIN` is explicitly configured).
- Helmet security headers enabled including Content Security Policy.
- Rate limiting is applied globally and per-route on sensitive endpoints (OAuth).
- Request body size is bounded (`BODY_LIMIT`, default 1 MiB).

### OAuth2
- OAuth callback enforces `state` validation (anti-CSRF) with short-lived single-use TTL.
- PKCE (Proof Key for Code Exchange) is used for the authorization flow.
- Error pages return generic messages without leaking internal details.

### Container hardening
- Runtime container runs as non-root user (`node`) by default.
- Prefer hardened flags in production: `--read-only`, `--cap-drop ALL`, `--security-opt no-new-privileges:true`.
- Redis requires password authentication in the default Docker Compose configuration.

### Input validation
- All database queries use parameterized placeholders (no SQL injection risk).
- Image enrichment validates URLs against private/internal IP ranges before fetching (SSRF protection).
- HTML output uses `escapeHtml()` to prevent XSS.
- Dynamic API key tokens enforce format and length bounds.

### Operational
- Use strong random keys and rotate secrets regularly.
- Keep dependencies up to date — CI runs `npm audit --audit-level=high` on every build.
