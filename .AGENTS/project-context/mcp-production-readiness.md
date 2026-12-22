# MCP production readiness

This document records the implemented MCP surface and release evidence. The
[MCP capability philosophy](./product-and-architecture.md#mcp-capability-philosophy)
sets the product standard. MCP uses the authenticated Next.js/Prisma tool
pipeline. Discovery resolves existing installations and grants without
changing them.

## Supported connection

- Endpoint: `/api/mcp`, stateless Streamable HTTP with JSON responses. Default `tools/list` uses `surface: "compact"` (omitting any of the 63 superseded fine-grained actions in `MCP_ACTION_REPLACEMENTS`—23 earlier single-item/subject replacements plus 40 fine-grained Exam Prep/Mock Tests actions including `assessment.get-detail` consolidated into 11 uniform dispatchers in `core.exam-prep@1.17.0` and `core.mock-tests@1.9.0`—whenever at least one replacement action is accessible to the caller, while preserving all batch replacements, destructive `*.delete` dispatchers, and unique actions); `CAPABILITY_GRANTS` discovery on `1.17.0`/`1.9.0` emits short `<= 22`-char `exam_*` / `mock_*` wire names from `COMPACT_MCP_WIRE_NAMES`, while older releases, `LEGACY_COMPAT` credentials, and `?surface=full` (`86` full workbench actions on `1.17.0`/`1.9.0`) retain canonical `core_exam_prep__*` / `core_mock_tests__*` names. `handleMcpToolCall` registers both short and canonical names and keeps all 63 hidden fine-grained actions callable directly for backward compatibility.
- Protocol negotiation: 2025-11-25, 2025-06-18 and 2025-03-26. Missing subsequent
  protocol header uses 2025-03-26 compatibility behavior. `initialize` advertises `serverInfo.icons` and concise action-oriented `instructions` (discovery IDs, minimum-call `mock_create_paper` -> `mock_publish_private`/`mock_publish_workspace` -> `launchUrl` flow, `>20` question batching via `mock_edit_paper`, student-first CBT guardrail, `_idempotencyKey`, and `expectedRevision`).
- Send `Authorization: Bearer <agent-key>` (or `x-api-key`), `Content-Type:
  application/json` and `Accept: application/json, text/event-stream`.
- Supabase access-token Bearer credentials are also verified with `getUser`.
  They may select an active membership through `x-workspace-id`; an invalid
  explicit selection never falls back to another workspace.
- Personal agent keys are bound to one workspace and their creator's current
  membership. Phase 2A supports scoped capability profiles (`read_only` [`5` compact tools],
  `oauth_workspace` [`8` compact tools], `non_destructive_authoring` [`21` compact tools],
  `full_workbench` [`23` compact tools — `9` Exam Prep + `14` Mock Tests fitting on a single `tools/list` page], or explicit `custom` selection) alongside frozen
  `LEGACY_COMPAT` compatibility keys, optional `purpose`, optional `expiresAt`,
  atomic rotation (`rotatedFromId`), and deployment floor enforcement
  (`SUPPORTED_CAPABILITY_RUNTIME_FLOOR = 2`). Removed members, archived
  workspaces, expired/revoked credentials, corrupt grants, unsupported runtime
  floors, and unsupported installation releases fail closed.
- Cookie-only authentication and credentials in URL query parameters are not
  supported. A browser session cannot silently become an MCP principal.
- Standalone GET streams and DELETE sessions return 405. No session ID is
  issued. The old `/api/mcp/sse` and `/api/mcp/messages` paths return 410 rather
  than accepting process-memory session capabilities on a serverless deployment.
- Developer keys require a client that supports custom authorization headers.
  Scoped OAuth and protected-resource discovery are conditional on deployment
  configuration and verification. See [OAuth deployment and verification](./mcp-oauth-deployment.md).

## Current capability coverage and gaps

This is the repository implementation, with hosted verification tracked in the deployment record. Effective access varies by credential, workspace membership, active installation, grants, resource visibility, and domain action. The trusted [MCP dispatcher](../../lib/mcp/server.ts) applies credential and installation checks to both listing and invocation. Declaring a manifest action establishes a possible capability. It does not give every connection access.

For the per-action matrix, effective discovery diagnostic, and the isolated reproduction of the nine-tool ChatGPT inventory, see the [capability audit](./mcp-capability-audit.md).

| Area | Implemented surface and current limit |
| --- | --- |
| Discovery and analysis | Bounded Exam Prep context and progress, assessment and question summaries, the acting learner's attempts, and eligible released analysis are exposed as permitted reads. Question summaries do not supply answer keys. Release and actor checks govern any detailed review. |
| Developer-key learning and assessment work | Trusted manifest operations can include syllabus and progress changes, question creation and updates, paper assembly and publication, eligible attempt actions, and released analysis. Actual availability depends on installation grants and action checks. Developer keys have workspace, membership, and revocation boundaries. The credential itself has no per-action scope. |
| OAuth Read & Write | The native-module `LEGACY_COMPAT` allowlist remains frozen at 12 Read-only and 20 Read & Write tools (`core.mock-tests@1.4.0` baseline). Under `CAPABILITY_GRANTS` with the staged `core.mock-tests@1.5.0` release, workspace writers (`OWNER`/`EDITOR`) may also explicitly consent to opt-in Mock Tests authoring capabilities (`assessment.bank.author`, `assessment.bank.batch`, `assessment.draft.author`, `assessment.draft.compose`, `assessment.readiness.read`, `major: 1`), exposing `question.create`, `question.update`, `question.create-batch`, `assessment.add-questions`, `assessment.reorder-questions`, `assessment.update`, `assessment.create-with-questions`, `assessment.apply-paper-changes`, and `assessment.validate` while excluding publication, deletions (`assessment.delete`, `question.delete`, `assessment.remove-question`), governance/visibility edits, and `VIEWER` mutations. |
| Candidate participation and release | Existing MCP attempt actions operate as the authenticated learner with normal attempt, revision, deadline and result-visibility rules. Their availability establishes no authorization to delegate an independent examination. The timed browser room provides the native candidate interaction. |
| Administration and high-impact actions | Credential and grant management remain authenticated web workflows. Broader scoped delegation for publication, sharing or destruction must follow the canonical action-specific controls. The existing developer-key contract is enforced by installation grants and action authorization. It does not supply a separate approval grant for every consequential action. |

The frozen compatibility profile keeps current OAuth grants limited to the reviewed reads and eight learner mutations. The module declarations record those decisions for [Exam Prep](../../lib/tools/definitions/exam-prep/capabilities.ts) and [Mock Tests](../../lib/tools/definitions/mock-tests/capabilities.ts). Allowing question authoring and paper assembly under a distinct grant is proposed work. It would need to keep candidate actions, publication, and irreversible changes independently controlled, and demonstrate cross-interface draft editing, safe retries, and denial across scopes, roles, and hidden resources.

The December 15 release verified consent, refresh, revocation, and developer-key compatibility against an isolated provider fixture. The deployment record distinguishes verified production Supabase discovery and signing keys from the remaining live external-client checks. [OAuth deployment and verification](./mcp-oauth-deployment.md#verification-status)

## Authorization and credential corrections

| Previous issue | Implemented behavior |
| --- | --- |
| Discovery fell back to every manifest on missing installations or DB failure | Only active matching versions and canonically equal trusted manifests with permitted actions are returned; malformed/drifted releases and errors never grant capabilities |
| Tool calls could install/reactivate tools and rewrite grants | Calls resolve existing installations only; the web installation workflow owns grants |
| PAT authentication impersonated OWNER | Current active membership and actual role are loaded on every request |
| Invalid tokens fell through to a logged-in cookie | Explicit authentication failure stays a failure |
| Complete token secrets were stored in `keyPrefix` and listed to members | New keys store SHA-256 hashes plus masked prefixes; list DTOs mask legacy values too |
| MCP URLs embedded secrets | Connection UI separates endpoint and Bearer header; URL secrets are rejected |
| Any editor could create integration access | Only owners create/revoke keys, inside authorized Prisma transactions; maximum 50 active keys |
| SSE sessions were process-local and messages trusted the session ID | Stateless transport; no memory-session module remains |
| Malformed id-less messages were silently accepted | JSON-RPC structure and IDs are validated before notification handling |
| Every mutation retry received a random key | A required `_idempotencyKey` is scoped/hashed with actor, workspace and action; retries retain the same key and arguments |
| Schemas lost composition and validation metadata | Complete trusted input schemas are preserved, with explicit mutation retry metadata and tool annotations |
| Runtime errors could expose SQL/connection details | Unexpected/tool-run failures use generic tool errors; known validation/access/revision messages remain actionable |

Creating a key displays its secret once. Closing settings or switching workspace
loses that recoverable copy. Existing keys remain valid; no tokens were created,
rotated or revoked during this work. The release coordinator's maintenance dry
run found three legacy rows with recoverable display prefixes. Conditional
Prisma transactions masked those three fields without changing hashes,
ownership, permissions or revocation state; a follow-up scan found zero
remaining recoverable prefixes. Redacted list DTOs also protect future reads.

The trusted dispatcher also validates current block agent access after membership,
release and grant checks for every non-web Exam Prep / Mock Tests invocation.
Direct IDs, reorder arrays, question targets and study-context IDs use a single
batched, typed existence query with active same-workspace installation and full
exam → subject → chapter → topic ancestry checks. Actor-owned schedule, manual
result and attempt IDs are resolved before checking their backing blocks. A
detached visible subject may be attached to a visible exam; this explicitly
establishes an ancestry edge rather than requiring one to already exist.
Cascading syllabus deletions reject hidden descendants, and agent submission
cannot write progress evidence to hidden question targets. Agent cloning retains
the community use case: a foreign source must be active, agent-visible, published,
public/unlisted and allow cloning. Ordinary web workflows keep their own existing
authorization. Read-only permission evaluation includes the root block type so a
bounded read with no write effects can satisfy the existing constrained grant.

Completed creation retries recheck visibility of their returned blocks. Legacy
Exam Prep mutation retries are normalized through the existing transactional
ToolRun records; current authorization is checked before content-bearing replay.
Exact completed deletion/detach retries return only an actor-bound acknowledgment,
without former content or descendant IDs. Archived workspaces cannot pass the
dispatcher's current membership check. These application checks introduce no SQL
policies, schema or credential changes.

## Tools and bounded data

The TypeScript manifests are the source of truth for action contracts. The
consolidated `core.exam-prep@1.17.0` and `core.mock-tests@1.9.0` releases preserve the full 86-action workbench inventory below while exposing compact consolidated dispatchers (`study.query`, `study.create`, `study.update` including `target: "subject"`, `scheduled-test.manage`, `test-record.manage`, `study.delete` including `entity: "subject"`, `assessment.query` including `view: "assessment_detail"` and agent-visible question `targets`, `attempt.query`, `assessment.manage-draft`, `attempt.manage`, `mock-tests.delete`) for `CAPABILITY_GRANTS` discovery (`23` compact tools), with rich JSON Schema descriptions on Exam Prep (`study.query`, `syllabus.apply`, `study.update`) and Mock Tests (`assessment.query`, `attempt.query`, `assessment.update` partial patches, question payloads without `textAnswer` and with optional `options[].position`, `assessment.create-with-questions`, `assessment.apply-paper-changes`, `assessment.manage-draft`, `attempt.manage`, `mock-tests.delete`, `assessment.publish-private`/`assessment.publish-workspace`). Use the [Exam Prep consolidated manifest](../../lib/tools/definitions/exam-prep/consolidated-manifest.ts)
and [Mock Tests manifest](../../lib/tools/definitions/mock-tests/manifest.ts) for current release versions and schema details. MCP checks for a trusted dispatcher binding before advertising a capability.

New discovery actions:

- `exam.list`: agent-visible exam IDs/titles, revisions and timestamps.
- `subject.list`: shared subject IDs, optionally constrained to an authorized exam.
- `subject.get-context`: one subject (with `summary`) and a page of chapters (each with `summary` and `important`); `chapterId` switches to that chapter's topics (also returning `summary` and `important` on both `chapter` and topic items) after validating the typed parent relation.
- `assessment.list`: agent-visible paper summaries, state, configured marks,
  question count and visible study-context IDs. No keys or solutions.
- `attempt.list`: the acting user's chronological history or active attempts,
  optionally filtered by assessment, status or title. Pages use immutable
  `startedAt`/ID ordering and return only evaluated scores, dates and elapsed
  time. Active agent-visible same-workspace assessment blocks constrain every
  query; no responses, answer text, solutions, metadata or another user's
  attempt IDs enter this summary.
- `question.list`: current actor's authored question summaries for reuse;
  400-character stem previews and option counts, without solutions or answer keys.

The previously unbound reads now have actual compatibility bindings:

- `exam.get-context` returns exam metadata and a bounded subject page; it does
  not promise an unbounded nested syllabus tree. Continue with cursor and
  `subject.get-context`.
- `subject.get-progress` uses canonical progress rules/policy and current-user
  manual TestRecord evidence. Its visible-syllabus rollup is capped at 200
  chapters, 500 topics and 500 results. Above those safety limits it explicitly
  returns `complete: false` and `progress: null`, never a partial full-rollup
  claim. CBT attempts remain separate evidence, matching the current web model.
- `exam.get-weak-topics` validates the full typed exam→subject→chapter→topic
  ancestry. It scans a bounded topic page, returns below-complete items sorted
  within that page, and supplies a continuation cursor. Test stage uses only
  this actor's assessment proficiency; other stages use subject progress targets.
  It is not a global-ranked weakest-topic query across an unlimited tree.

Inventory pages read at most 51 rows and return at most 50, default 25.
Keyset cursors and typed relation boundaries preserve workspace/installation
and agent-access checks on every page. Tool discovery itself returns 40 tools
per page. Read actions use explicit `readOnly: true` effects with no fabricated
block writes; their normal ToolRun audit record is the only persistence.
The legacy question-roster, analysis and weak-topic reads also declare their
actual read-only effects. Unscoped subject inventory requires a visible exam
ancestor. Assessment context IDs are batch-validated through their entire typed
study ancestry before inclusion; a visible leaf under a hidden parent is not
disclosed as a usable context.

## Mutation retry behavior

After validating current membership, installation, trusted release and grants,
the dispatcher normalizes retries for the legacy raw-key Exam Prep mutation
handlers. Their transaction already commits the ToolRun and domain change
atomically under the unique installation/idempotency-key constraint. A repeated
non-web call now returns the committed result rather than a wrapped uniqueness
failure; a concurrent loser looks up that same winner without executing another
mutation. The saved actor, workspace, action, handler, credential identity, invocation source and canonical input must match. A retry across releases also requires the explicitly compatible exact historical artifact. Existing key hashes are retained so another credential cannot create a duplicate with the same key. OAuth refreshes share the authorized connection identity and must present the current grant epoch.

Normal replay validates current target and output-block access before returning
any former IDs. Deleted/detached targets cannot always be resolved through a live
syllabus tree, so their exact actor-bound retry returns only an opaque
`completed: true, replayed: true` receipt with the original run ID. It never
returns cached titles, descendant IDs or former private metadata. Incomplete
runs and missing/malformed payloads fail closed. Existing web behavior and modern
`st1_`/`mt1_` reservation handlers keep their own retry protocols; this adapter
does not change Goals & Paths handlers.

Dispatched Exam Prep and Mock Tests operations check authorization inside the
transaction that reads protected data or commits a domain change. The
Serializable snapshot is the authorization linearization point. Shared row
locks on membership, workspace, installation, definition, release, grants and
credential hold existing policy rows through commit. A competing policy update
that wins first forces authorization to run on a fresh snapshot. Resource
predicates use that same snapshot, and the existing paper and attempt guards
still control deadline, publication, submission and grading state. A replay
takes a new snapshot and rechecks shared paper availability before disclosing
a cached community attempt receipt. Provider administration occurring outside
Character Arc remains subject to the provider's token validity and its separate
revocation propagation. Character Arc's grant epoch and local/provider
revocation markers are enforced inside the application transaction.

Legacy exam subject recommendations now cap graph/result work at 2000 records,
filter agent-hidden descendants and recompute cached progress from the visible
subset before generating suggestions. Personal weak-topic reads in assessment
analysis similarly filter active agent-visible source blocks for MCP, while
web reads retain their existing behavior. Live attempt analysis is gated by the
canonical evaluated-only guard implemented in the release's security work.

## Transport limits and deployment settings

- Maximum incoming JSON body: 1 MiB, enforced both by Content-Length and a
  streaming byte counter. UTF-8/JSON/content-type/Accept errors are explicit.
- Origin validation occurs before auth/data access. `MCP_ALLOWED_ORIGINS` accepts
  comma-separated exact origins; `NEXT_PUBLIC_SITE_URL` supplies the application
  origin. No wildcard or opaque `null` origin is accepted. No-Origin desktop or
  server clients still require credentials. Production must configure the site
  URL; arbitrary request Host headers do not authorize browser origins.
- Responses use `Cache-Control: no-store`, `nosniff` and origin-varying CORS.
- Authentication outages return a generic service-unavailable failure instead
  of falling through to another credential source.
- Apply ingress/WAF limits for authentication abuse, concurrent requests and
  long-running actions on the deployment host. There is no misleading
  process-local rate limiter pretending to coordinate across serverless instances.
- Workspace PATs are long-lived until revoked and are not per-tool/per-action
  scoped tokens. Installation grants and block agent access constrain them.
  Scoped OAuth adds consent and short-lived access tokens on configured
  deployments. Public third-party distribution remains subject to provider,
  client interoperability and load validation.

## Verification and operational commands

`npx tsx scripts/verify-mcp-endpoint.ts` is safe without a key: it checks denial,
Origin, URL-secret and legacy transport boundaries. Set `MCP_API_KEY` explicitly
for optional authenticated initialize/notification/discovery checks. It never
queries the DB for credentials, creates tokens, executes domain mutations or
prints secret-bearing URLs. The old credential-recovering challenger harness
now delegates to this safe verifier.

Discovery evaluates current grants and the trusted release on every request.
Published inventory tools expose a structured paginated output schema. Tool
invocation looks up the requested installation only and dispatches through
the shared tool executor. A concurrent retry may return `RUN_IN_PROGRESS`.
Wait for the original request, then reuse the exact operation key and inputs
to retrieve the committed result. Changed arguments require a new key.

Run `bash scripts/cloud-fixture/run.sh node --import tsx scripts/verify-mcp-fixture-workflow.ts`
against the existing disposable fixture after its first browser sign-in. The
script creates a synthetic exam and subject, verifies paginated discovery,
concurrent replay, same-key argument rejection and subject context, and
prints fixture navigation IDs for browser review. It checks that Auth, the app
and both database URLs point at the local fixture before starting.

`npx tsx scripts/sanitize-mcp-prefixes.ts` is a dry run by default. An explicit
`--apply` replaces only recoverable legacy display prefixes with masked values;
hashes, ownership, permissions and revocation state are unchanged. It scans in
100-row pages, uses conditional updates to avoid overwriting concurrent changes,
and prints counts only. The release coordinator applied it to three legacy
display fields after the dry run. The CLI loads ignored `.env.local` before
Prisma and requires a configured database URL instead of a local default.

Focused evidence is under ignored `scratch/mcp-*`: protocol/security, route,
credential transaction, bounded inventory and read-privacy regressions plus the
live unauthenticated HTTP verifier. Root owns integrated TypeScript/build,
registry synchronization and browser inspection of the connection settings.
This evidence covers the original developer-key release. The
[OAuth verification record](./mcp-oauth-deployment.md#verification-status),
[worker closure verification](./assessment-worker-deployment.md#production-closure-verification-15-december-2026),
and [Phase 1 rollout closure log](./PROJECT_LOGS.md#2026-12-15--phase-1-hosted-rollout-closure-and-production-verification)
track the subsequent isolated full-stack and hosted production checks. Neither
record certifies sustained hosted load capacity.

Primary protocol references checked for this implementation:
[Streamable HTTP transport](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports),
[tools and errors](https://modelcontextprotocol.io/specification/2025-11-25/server/tools),
and [Supabase verified getUser](https://supabase.com/docs/reference/javascript/auth-getuser).
The lightweight Supabase changelog fetch was attempted but unavailable; no
Supabase configuration, SDK contract or RLS policy was introduced by this work.
