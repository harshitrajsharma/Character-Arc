#!/usr/bin/env bash
set -euo pipefail
cd /workspace/Character-Arc
runtime=/workspace/.character-arc-runtime
if [[ ! -r "$runtime/fixture/app.env" || $# -eq 0 ]]; then
  printf 'Run bash scripts/cloud-fixture/prepare.sh first and supply a command.\n' >&2
  exit 1
fi

export PATH="$runtime/node_modules/.bin:$PATH"
export npm_config_cache="$runtime/npm-cache"
export NEXT_TELEMETRY_DISABLED=1
export SUPABASE_SECRET_KEY='' SUPABASE_SERVICE_ROLE_KEY='' AI_GATEWAY_API_KEY='' MCP_API_KEY=''
export E2E_ALLOW_MUTATIONS=0
set -a
source "$runtime/fixture/app.env"
set +a
if executable=$(command -v chromium); then
  export PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH="$executable"
fi
exec "$@"
