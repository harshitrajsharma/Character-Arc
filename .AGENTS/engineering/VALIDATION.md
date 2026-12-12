# Validation

- Baseline browser measurement completed with no uncaught page exceptions. See [baseline](BASELINE.md).
- `git apply --reverse --check` matched the preserved environment patch before the cloud setup checkpoint.
- `npm run verify` passed Prisma validation, tool manifests, TypeScript, runtime lint and 564 tests. Scoped lint also passed for edited scripts. Broad lint had a previously recorded baseline of 48 errors and six warnings outside the mission changes.
- The production build using the checked-in start skill's CI placeholders exited 0. TypeScript and static generation of 16 pages passed.
- `scripts/e2e-navigation-review.ts` passed desktop/mobile checks, sidebar reload persistence, stable parent breadcrumb, long title truncation, exam-to-subject navigation, and tab/browser history. Synthetic screenshots were visually inspected.
- `scripts/verify-authenticated-mcp-browser.ts` passed browser sign-in, settings, authentication boundaries and three bounded inventory tools. `scripts/verify-mcp-fixture-workflow.ts` discovered 67 tools on two pages, created and found an exam and subject, and proved concurrent same-key mutation produced only one record.
- On request, the updated dev server was also started with the remote Supabase variables. The test account received a browser session. The hosted workspace returned HTTP 500 and the Prisma query failed with `EAI_AGAIN`. The local fixture remained the basis of authenticated product validation.
- The protocol work was checked against the official 2025-11-25 Streamable HTTP and tools specifications. The fixture harness is a real HTTP integration check. Third-party client and hosted testing remain separate gates.
