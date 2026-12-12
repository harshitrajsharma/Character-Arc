# Character Arc environment review

Use the saved private **Character-Arc** Cloud environment. Keep the existing repository and mount, environment-variable bindings, privacy settings and SSH access. Stage the draft for review before publishing it.

1. Replace the diagnostic install script with `install.sh` from this directory. It is the script already executed in the coding runtime.
2. Set the start skill to `START-SKILL.md`. This retains the verified start instructions and adds the separate loopback fixture workflow. Keep fixture startup on demand.
3. Use a repository ref that includes `scripts/cloud-fixture` and the system Chromium support in the browser review scripts. Keep generated fixture credentials and state on the runtime.
4. Keep the `package_managers` preset and the existing custom hosts. The reviewed custom hosts are listed below. The Playwright Chromium archive redirects to `storage.googleapis.com`. `playwright.download.prss.microsoft.com` is a Playwright download mirror.

```text
ai-gateway.vercel.sh
api.github.com
aws-1-ap-south-1.pooler.supabase.com
binaries.prisma.sh
cdn.playwright.dev
geewbfspubezymhiiydm.supabase.co
github.com
playwright.download.prss.microsoft.com
registry.npmjs.org
storage.googleapis.com
```

The package-manager preset supplies GHCR and the GitHub container package CDN for pulling the pinned fixture images. The pooler needs an approved native PostgreSQL route on ports 5432 and 6543. HTTPS allowlist membership alone did not carry a PostgreSQL handshake in the inspected runtime. Use the isolated fixture until a native route can be verified.

After saving and publishing, launch a fresh task from the reviewed version. Confirm the install log reports successful dependency installation and Prisma generation. Run the appropriate startup path, verify a real browser sign-in and the authenticated MCP inventory calls, then run `npm run verify` and the CI-style production build. Confirm the Playwright download redirect from the fresh runtime if using managed browser binaries.
