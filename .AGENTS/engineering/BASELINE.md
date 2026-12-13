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

## Assessment reliability baseline

The previous production build ran against the isolated fixture with a synthetic
20-question paper. A one-candidate run reached its first question in 1,190 ms and
its result in 1,752 ms. Six numeric edits generated six answer saves.
Two candidates reached the first question in 2,323 and 2,363 ms and reached
results in 3,466 and 3,555 ms. Their latest numeric edits took 4,525 and 4,552 ms
to show save acknowledgement. The one- and two-candidate runs checked persisted
responses, grades and targeted evidence. Raw local logs are
`scratch/assessment-fixture-baseline-1.log` and
`scratch/assessment-fixture-baseline-2.log`. These are small fixture samples.

The two-candidate production browser comparison uses sample medians. Both runs
used the loopback fixture. The current sample ran with the web process and its
independent worker on a two-vCPU machine. All response and evidence assertions passed.

| Measure | Previous | Durable client and worker |
| --- | ---: | ---: |
| Start to usable question | 2,343 ms | 2,582 ms |
| Six-key edit including Playwright input pacing | 463 ms | 192 ms |
| Last key to save acknowledgement | 4,539 ms | 801 ms |
| Next question | 109 ms | 82 ms |
| Resume and restore | 1,668 ms | 1,031 ms |
| Submit to result UI | 3,511 ms | 5,457 ms |
| Browser action requests across two candidates | 20 | 8 |

The current run recorded a median submission action response of 953 ms and
27.5 ms in the audited acceptance transaction. Independent grading and browser
polling account for part of the end-to-end result time. Per-candidate navigation
used zero action requests. Chromium tracked median 39.5 ms of main-thread task
time across navigation, including 7.5 ms of layout and style work. The historical
run did not capture CDP metrics or per-phase SQL counts. A separate current sample
overlapping browser and tooling checks measured 1,919 ms to acknowledge the last
edit and 7,609 ms to render the result.
