#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

stage='locating the checkout and installed toolchain'
trap 'status=$?; printf "Character Arc fixture failed while %s (exit %s).\n" "$stage" "$status" >&2; exit "$status"' ERR
cd /workspace/Character-Arc
runtime=/workspace/.character-arc-runtime
fixture="$runtime/fixture"
export PATH="$runtime/node_modules/.bin:$PATH"
export npm_config_cache="$runtime/npm-cache"
test -x "$runtime/node_modules/.bin/node"
test -x node_modules/.bin/prisma

mkdir -p "$fixture"
chmod 700 "$fixture"
exec 9>"$fixture/prepare.lock"
flock 9

stage='creating private credentials for the loopback fixture'
if [[ ! -e "$fixture/compose.env" ]]; then
  node --input-type=module - "$fixture/compose.env" <<'JS'
import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const variables = {
  FIXTURE_DB_PASSWORD: randomBytes(24).toString('base64url'),
  FIXTURE_JWT_SECRET: randomBytes(48).toString('base64url'),
  FIXTURE_TEST_PASSWORD: `LocalAa9-${randomBytes(20).toString('base64url')}`,
};
writeFileSync(process.argv[2], Object.entries(variables).map(([key, value]) => `${key}=${value}\n`).join(''), { mode: 0o600, flag: 'wx' });
JS
fi

stage='starting the private PostgreSQL and Auth containers'
unset FIXTURE_DB_PASSWORD FIXTURE_JWT_SECRET FIXTURE_TEST_PASSWORD
export FIXTURE_GATEWAY_CONFIG="$fixture/kong.yaml"
install -m 0644 scripts/cloud-fixture/kong.yaml "$FIXTURE_GATEWAY_CONFIG"
compose=(docker compose --env-file "$fixture/compose.env" -f scripts/cloud-fixture/compose.yaml)
"${compose[@]}" up --detach --wait --wait-timeout 120 db
"${compose[@]}" exec -T db psql --no-psqlrc -U supabase_admin -d postgres --set=ON_ERROR_STOP=1 --quiet <<'SQL'
\getenv role_password POSTGRES_PASSWORD
ALTER ROLE supabase_auth_admin PASSWORD :'role_password';
SELECT 'CREATE DATABASE character_arc_fixture WITH OWNER postgres TEMPLATE template0'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'character_arc_fixture')
\gexec
SQL
"${compose[@]}" up --detach --wait --wait-timeout 120

stage='applying checked-in migrations to the fixture database'
set -a
source "$fixture/compose.env"
set +a
export DATABASE_URL="postgresql://postgres:${FIXTURE_DB_PASSWORD}@127.0.0.1:55432/character_arc_fixture"
export DIRECT_URL="$DATABASE_URL"
unset FIXTURE_DB_PASSWORD FIXTURE_JWT_SECRET
./node_modules/.bin/prisma migrate deploy
./node_modules/.bin/prisma db execute --file scripts/cloud-fixture/schema-indexes.sql
./node_modules/.bin/prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code
npm run db:secure-isolation
npm run db:sync-registry

stage='verifying Auth and preparing the synthetic E2E account'
node scripts/cloud-fixture/seed-auth.mjs "$fixture/app.env"
printf 'Character Arc fixture ready on loopback. Start it with bash scripts/cloud-fixture/run.sh npm run dev -- --hostname 127.0.0.1 --port 3200\n'
