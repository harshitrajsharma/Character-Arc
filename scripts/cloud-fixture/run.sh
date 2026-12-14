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
export SUPABASE_SERVICE_ROLE_KEY='' AI_GATEWAY_API_KEY='' MCP_API_KEY=''
export E2E_ALLOW_MUTATIONS=0
set -a
source "$runtime/fixture/app.env"
set +a
node --input-type=module - <<'JS'
for (const key of ['DATABASE_URL', 'DIRECT_URL']) {
  const url = new URL(process.env[key])
  if (url.protocol !== 'postgresql:' || url.host !== '127.0.0.1:55432' ||
      url.pathname !== '/character_arc_fixture' || url.search || url.hash) {
    throw new Error('The development command requires the isolated Character Arc database.')
  }
}
if (process.env.NEXT_PUBLIC_SUPABASE_URL !== 'http://127.0.0.1:55421') {
  throw new Error('The development command requires the isolated Supabase gateway.')
}
JS
export NEXT_PUBLIC_CHARACTER_ARC_LOCAL_AUTH=1
if executable=$(command -v chromium); then
  export PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH="$executable"
fi
exec "$@"
