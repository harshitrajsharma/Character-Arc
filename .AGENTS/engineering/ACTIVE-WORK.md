# Active work

The assessment reliability branch is based on main after PR #3. It implements a
client-first exam room, durable local drafts, scoped syllabus updates, and a
durable PostgreSQL submission and grading pipeline. The receipt and grading
worker have separate latency and throughput budgets. See [BASELINE.md](BASELINE.md)
for the pre-change browser sample, [VALIDATION.md](VALIDATION.md) for current
evidence, and [BACKLOG.md](BACKLOG.md) for integration and capacity gates.
