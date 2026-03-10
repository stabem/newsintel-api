#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${BASE_URL:-http://localhost:8090}"
API_KEY="${API_KEY:-dev-newsintel-key}"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

require_json_field() {
  local file="$1"
  local expression="$2"
  local error_message="$3"

  node -e "const fs=require('fs'); const payload=JSON.parse(fs.readFileSync(process.argv[1], 'utf8')); if (!(${expression})) { console.error(process.argv[2]); process.exit(1); }" "$file" "$error_message"
}

printf '\n[smoke] healthz\n'
healthz_file="$TMP_DIR/healthz.json"
for attempt in {1..30}; do
  if curl -fsS "$BASE_URL/healthz" >"$healthz_file"; then
    break
  fi
  sleep 1
  if [[ "$attempt" -eq 30 ]]; then
    echo "healthz not reachable after 30s" >&2
    exit 1
  fi
done
cat "$healthz_file"
require_json_field "$healthz_file" "payload && payload.success === true && payload.data && payload.data.status === 'ok'" "healthz contract mismatch"

printf '\n[smoke] briefing (authenticated)\n'
briefing_file="$TMP_DIR/briefing.json"
curl -fsS "$BASE_URL/briefing?format=digest&limit=6" \
  -H "Authorization: Bearer $API_KEY" | tee "$briefing_file"
require_json_field "$briefing_file" "payload && payload.success === true" "briefing success flag missing"
require_json_field "$briefing_file" "payload && payload.status === 'ok'" "briefing status is not ok"
require_json_field "$briefing_file" "payload && payload.sections && Array.isArray(payload.sections.world) && payload.sections.world.length > 0" "briefing world section is empty"

printf '\n[smoke] ok\n'
