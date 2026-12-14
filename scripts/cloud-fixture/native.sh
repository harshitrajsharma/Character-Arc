#!/usr/bin/env bash
set -euo pipefail
umask 077
cd /workspace/Character-Arc
runtime=/workspace/.character-arc-runtime
native="$runtime/native-cli"
project="$native/project"
cli="$native/package/bin/supabase"
export PATH="$runtime/node_modules/.bin:$PATH"
export SUPABASE_HOME="$native/home"
unset SUPABASE_STACK SUPABASE_STACK_ID SUPABASE_ACCESS_TOKEN
mkdir -p "$project/supabase" "$SUPABASE_HOME" "$runtime/fixture"
exec 9>"$runtime/fixture/native.lock"
flock 9
source scripts/cloud-fixture/settings.sh
install -m 600 scripts/cloud-fixture/native.toml "$project/supabase/config.toml"
case "${1:-status}" in
  start)
    node scripts/cloud-fixture/native-start.mjs "$native" "$project"
    printf '%s\n' "$FIXTURE_SITE_URL" > "$runtime/fixture/site-url"
    printf 'Native Supabase ready on loopback ports 55421 and 55432.\n'
    ;;
  status|stop)
    if [[ "${1:-status}" == stop ]]; then
      (cd "$project" && "$cli" stop)
    else
      curl -fsS --max-time 5 -o /dev/null http://127.0.0.1:55421/auth/v1/health
      curl -fsS --max-time 5 -o /dev/null http://127.0.0.1:55421/storage/v1/status
      printf 'Local Supabase Auth and Storage are ready.\n'
      bash scripts/cloud-fixture/run.sh node --import tsx -e '
        import("./lib/prisma.ts").then(async ({prisma}) => {
          try { console.log(await prisma.$queryRaw`SELECT 1 AS healthy`) }
          finally { await prisma.$disconnect() }
        }).catch(() => { console.error("Local Prisma health check failed"); process.exitCode = 1 })
      '
    fi
    ;;
  reset)
    if [[ "${2:-}" != --confirm ]]; then
      printf 'Stop the app and worker, then repeat with reset --confirm to discard only this native stack’s data.\n' >&2
      exit 2
    fi
    (cd "$project" && "$cli" stack destroy --yes)
    rm -f -- "$runtime/fixture/app.env" "$runtime/fixture/native-status.json"
    flock -u 9
    bash scripts/cloud-fixture/prepare.sh
    bash scripts/cloud-fixture/seed.sh
    ;;
  *)
    printf 'Usage: %s {start|status|stop|reset --confirm}\n' "$0" >&2
    exit 2
    ;;
esac
