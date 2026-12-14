---
name: character-arc-start
description: Start Character Arc with its self-contained native Supabase development environment in Codex Cloud.
---

Run from `/workspace/Character-Arc`. If the environment install step has not run, execute `bash scripts/cloud-fixture/install.sh`. Check that the environment has a private HTTP Preview on port 3000. Export the exact assigned URL as `CHARACTER_ARC_PREVIEW_URL`.

Use the Cloud terminal or outer executor to start the native stack, then seed it.

```bash
bash scripts/cloud-fixture/prepare.sh
bash scripts/cloud-fixture/seed.sh
bash scripts/cloud-fixture/native.sh status
```

Run these in separate terminals so both remain active.

```bash
bash scripts/cloud-fixture/run.sh npm run dev -- --hostname 0.0.0.0 --port 3000
bash scripts/cloud-fixture/run.sh npm run assessment:worker
```

Wait for `/login` to respond on port 3000. Share only the configured private preview URL. The local account is `character-arc-cloud-fixture@example.com`. The owner can read its generated development password from the Cloud terminal using the command in `README.md`. Keep private runtime files, browser cookies, and service keys out of chat, source control, and test logs.

Use `scripts/cloud-fixture/run.sh` for all local app and database commands. The browser regression, reset, health and stop commands are in `README.md`.
