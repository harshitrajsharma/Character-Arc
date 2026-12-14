#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
cd /workspace/Character-Arc
runtime=/workspace/.character-arc-runtime
fixture="$runtime/fixture"
native="$runtime/native-cli"
export PATH="$runtime/node_modules/.bin:$PATH"
export SUPABASE_HOME="$native/home"
unset SUPABASE_STACK SUPABASE_STACK_ID SUPABASE_ACCESS_TOKEN
mkdir -p "$fixture"
exec 8>"$fixture/prepare.lock"
flock 8
source scripts/cloud-fixture/settings.sh

case "${1:-all}" in
  all) bash scripts/cloud-fixture/native.sh start ;;
  migrate) ;;
  *) printf 'Usage: %s [migrate]\n' "$0" >&2; exit 2 ;;
esac

# Status includes secrets. Capture it directly to a private file for the initializer.
(cd "$native/project" && "$native/package/bin/supabase" status --output-format json) > "$fixture/native-status.json"
node scripts/cloud-fixture/native-database.mjs "$fixture"
bash scripts/cloud-fixture/run.sh ./node_modules/.bin/prisma migrate deploy
bash scripts/cloud-fixture/run.sh ./node_modules/.bin/prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code
bash scripts/cloud-fixture/run.sh npm run db:secure-isolation
bash scripts/cloud-fixture/run.sh npm run db:sync-registry
printf 'Character Arc local migrations and registry are ready.\n'
