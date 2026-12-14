#!/usr/bin/env bash
set -euo pipefail
cd /workspace/Character-Arc
exec bash scripts/cloud-fixture/run.sh bash -euc '
  node --import tsx scripts/cloud-fixture/seed-data.ts provision
  bun scripts/seed-gate-cs-demo.ts --workspace-slug "$E2E_WORKSPACE_SLUG" --actor-id "${E2E_WORKSPACE_SLUG#personal-}" --confirm
  node --import tsx scripts/cloud-fixture/seed-data.ts assessments
'
