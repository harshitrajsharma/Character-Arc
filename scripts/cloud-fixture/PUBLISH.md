# Publish the Character Arc development environment

1. Choose a repository ref containing this checkout’s `scripts/cloud-fixture` changes.
2. Use the Debian x86-64 Cloud image with a writable workspace and system Chromium. The install script provisions the locked Node.js, npm, Bun, and application packages. Use `cd /workspace/Character-Arc && bash scripts/cloud-fixture/install.sh` as the environment install command.
3. Replace the environment start skill with `scripts/cloud-fixture/START-SKILL.md`. Remove any older initialization command that starts the scratch Supabase Docker stack. It consumes disk and memory as a separate project. The native runtime needs no Docker daemon.
4. Enable the private HTTP Preview on **3000**. Leave PostgreSQL **55432** and the gateway **55421** out of the preview list. Use the exact assigned preview URL as `CHARACTER_ARC_PREVIEW_URL` when running preparation.
5. Keep HTTPS package access for the applicable package-manager preset, `registry.npmjs.org`, `binaries.prisma.sh`, and `supabase-cli-artifacts.s3.us-east-1.amazonaws.com`. If using Playwright downloads, allow the official browser archive and its redirects. Local development needs no Tailscale authorization and no hosted database, Supabase, or AI Gateway credential bindings. Use a separate saved environment for hosted checks.
6. Save and publish the configuration. Start a fresh Cloud task and run the startup commands in the start skill. Each new machine can rebuild the fixture from the checked-in migrations and synthetic seed. Use a separate terminal for the assessment worker.

Use a Cloud terminal or the outer executor for native stack lifecycle operations when the command sandbox restricts the agent's home directory. The CLI writes its native port registry there. Keep the app’s HTTP port private and the runtime state outside the checkout.
