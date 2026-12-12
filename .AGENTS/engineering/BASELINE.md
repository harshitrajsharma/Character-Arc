# Product baseline

Measured on the Cloud fixture in Next development mode before the mission changes. Chromium desktop, 1440 × 900, one login and three direct navigations per route. Elapsed time ends at the first visible H1.

| Route | First sample | Median of two subsequent samples |
| --- | --- | --- |
| Workspace | 1,329 ms | 1,403 ms |
| Exam Prep | 8,358 ms | 1,534 ms |
| Assessments | 7,123 ms | 1,587 ms |
| Goals and Paths | 3,473 ms | 1,392 ms |

Anonymous landing observed LCP of 1,352 ms, CLS of 0, and TTFB of 636 ms. Cold route timings include compilation. These are local samples. Prior Cloud verification recorded 560 tests passing and the hosted PostgreSQL DNS/TCP block.

The repeat run used the same browser harness after a dev-server restart. The fixture then contained synthetic tests' exam and subject rows. The table compares heading-visible times and reports the mixed warm results directly.

| Route | First sample before → after | Warm median before → after |
| --- | --- | --- |
| Workspace | 1,329 → 1,597 ms | 1,403 → 1,331 ms |
| Exam Prep | 8,358 → 5,556 ms | 1,534 → 1,454 ms |
| Assessments | 7,123 → 6,057 ms | 1,587 → 1,636 ms |
| Goals and Paths | 3,473 → 3,662 ms | 1,392 → 1,480 ms |

The repeat public landing recorded LCP 1,116 ms, CLS 0, and TTFB 245 ms. Neither run produced an uncaught page exception. Three development samples per route establish direction and variability. They do not establish a speedup on the hosted system or field INP. Repeat with `bash scripts/cloud-fixture/run.sh node scripts/measure-workspace-navigation.mjs`.
