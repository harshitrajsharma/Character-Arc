# Active work

Branch `codex/assessment-production-foundations` starts from the merged assessment reliability release. Preserve the client-first exam room, journal and durable grading queue. The production change set closes authoring and single-answer revision gaps, adds candidate-owned shared practice, wires bounded hosted grading and makes Exam Prep and Assessments native. See [VALIDATION.md](VALIDATION.md) for measured results and [BACKLOG.md](BACKLOG.md) for open work.

The MCP amendment adds standards-based OAuth alongside existing developer keys. Use Supabase Auth for OAuth protocol operations and preserve current installation, membership and resource checks. OAuth requires verified workspace consent, a resource-bound access token and connection revocation. Keep the new capability disabled on deployments lacking those prerequisites. See the [OAuth runbook](../project-context/mcp-oauth-deployment.md) for protocol evidence and provider and client verification gates.

PR #5 also pins new attempts to immutable publications and supports fixed-time result release through the existing grading worker. Scheduled community admission and a shared examination deadline remain separate work. The [handoff](HANDOFF.md) records the boundary and verification requirements.
