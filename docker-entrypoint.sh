#!/bin/sh
set -e

echo "[entrypoint] Running migrations..."
node -e "require('./dist/scripts/migrate.js')" || echo "[entrypoint] Migration skipped or failed (non-fatal)"

echo "[entrypoint] Starting server..."
exec node dist/index.js
