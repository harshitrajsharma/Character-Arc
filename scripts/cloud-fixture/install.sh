#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

stage='opening the Character Arc checkout'
trap 'status=$?; printf "Character Arc setup failed while %s (exit %s).\n" "$stage" "$status" >&2; exit "$status"' ERR
cd /workspace/Character-Arc
test -f package-lock.json

stage='installing the pinned Node.js, npm, and Bun toolchain'
runtime_dir=/workspace/.character-arc-runtime
mkdir -p "$runtime_dir"
export npm_config_cache="$runtime_dir/npm-cache"
npm install --prefix "$runtime_dir" --no-audit --no-fund \
  node@22.24.0 npm@11.19.1 bun@1.3.13
export PATH="$runtime_dir/node_modules/.bin:$PATH"
node --version
npm --version
bun --version

stage='installing dependencies from package-lock.json; check npm registry access if this fails'
npm ci --no-audit --no-fund
# The installed dependencies are sufficient for development. Disposable download
# caches compete with native PostgreSQL and Turbopack for workspace disk.
rm -rf -- "$npm_config_cache/_cacache"

stage='generating Prisma Client; check access to binaries.prisma.sh if engine installation fails'
# Generation only reads the schema. This fallback never reaches the application or a database.
DATABASE_URL='postgresql://generate:generate@127.0.0.1:5432/generate' DIRECT_URL='' \
  npm run db:generate

printf 'Character Arc locked dependencies installed and Prisma Client generated.\n'
