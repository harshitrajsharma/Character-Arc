# MCP action-by-action capability matrix

This source inventory was generated from the [MCP capability diagnostic](./mcp-capability-audit.md#read-only-diagnostic). It assumes a current trusted release and the manifest's declared default grants. A live workspace can be more restrictive. Each OAuth Read-only column applies to all three roles. An OAuth Read & Write grant simulated for a VIEWER reduces to the Read-only column because of the server's role gate.

OW means `blocks.write.owned` and OR means `blocks.read.owned`. Key O/E covers OWNER and EDITOR using a developer key. Key V is a role simulation for a credential whose holder currently has VIEWER membership. Yes means eligible for discovery, with resource-specific checks still applied at invocation. The last column compares with the user-reported OAuth ChatGPT inventory.

## core.goals-paths 1.0.0

All five manifest declarations are paused. Settings counts zero actions because it reads the active source registry.

| Registered action | MCP tool name | Binding | Permission | Key O/E | Key V | OAuth Read-only | OAuth Read & Write O/E | Reported ChatGPT |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `arc.create` | `core_goals_paths__arc_create` | Paused | OW | — | — | — | — | Excluded by pause |
| `arc.check-in` | `core_goals_paths__arc_check_in` | Paused | OW | — | — | — | — | Excluded by pause |
| `arc.set-status` | `core_goals_paths__arc_set_status` | Paused | OW | — | — | — | — | Excluded by pause |
| `arc.update` | `core_goals_paths__arc_update` | Paused | OW | — | — | — | — | Excluded by pause |
| `arc.delete` | `core_goals_paths__arc_delete` | Paused | OW | — | — | — | — | Excluded by pause |

## core.exam-prep 1.12.0

| Registered action | MCP tool name | Binding | Permission | Key O/E | Key V | OAuth Read-only | OAuth Read & Write O/E | Reported ChatGPT |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `exam.create` | `core_exam_prep__exam_create` | Yes | OW | Yes | — | — | Yes | Visible |
| `exam.update` | `core_exam_prep__exam_update` | Yes | OW | Yes | — | — | — | Outside OAuth scope |
| `exam.update-settings` | `core_exam_prep__exam_update_settings` | Yes | OW | Yes | — | — | — | Outside OAuth scope |
| `exam.delete` | `core_exam_prep__exam_delete` | Yes | OW | Yes | — | — | — | Outside OAuth scope |
| `subject.create` | `core_exam_prep__subject_create` | Yes | OW | Yes | — | — | Yes | Visible |
| `exam.attach-subject` | `core_exam_prep__exam_attach_subject` | Yes | OW | Yes | — | — | — | Outside OAuth scope |
| `exam.detach-subject` | `core_exam_prep__exam_detach_subject` | Yes | OW | Yes | — | — | — | Outside OAuth scope |
| `exam.reorder-subjects` | `core_exam_prep__exam_reorder_subjects` | Yes | OW | Yes | — | — | — | Outside OAuth scope |
| `chapter.create` | `core_exam_prep__chapter_create` | Yes | OW | Yes | — | — | — | Outside OAuth scope |
| `topic.create` | `core_exam_prep__topic_create` | Yes | OW | Yes | — | — | — | Outside OAuth scope |
| `chapter.update` | `core_exam_prep__chapter_update` | Yes | OW | Yes | — | — | — | Outside OAuth scope |
| `chapter.delete` | `core_exam_prep__chapter_delete` | Yes | OW | Yes | — | — | — | Outside OAuth scope |
| `topic.update` | `core_exam_prep__topic_update` | Yes | OW | Yes | — | — | — | Outside OAuth scope |
| `topic.delete` | `core_exam_prep__topic_delete` | Yes | OW | Yes | — | — | — | Outside OAuth scope |
| `chapter.reorder` | `core_exam_prep__chapter_reorder` | Yes | OW | Yes | — | — | — | Outside OAuth scope |
| `topic.reorder` | `core_exam_prep__topic_reorder` | Yes | OW | Yes | — | — | — | Outside OAuth scope |
| `topic.set-progress` | `core_exam_prep__topic_set_progress` | Yes | OW | Yes | — | — | Yes | Visible |
| `topic.set-learning` | `core_exam_prep__topic_set_learning` | Yes | OW | Yes | — | — | — | Outside OAuth scope |
| `topic.record-revision` | `core_exam_prep__topic_record_revision` | Yes | OW | Yes | — | — | — | Outside OAuth scope |
| `topic.record-practice` | `core_exam_prep__topic_record_practice` | Yes | OW | Yes | — | — | — | Outside OAuth scope |
| `topic.record-test` | `core_exam_prep__topic_record_test` | Yes | OW | Yes | — | — | — | Outside OAuth scope |
| `scheduled-test.create` | `core_exam_prep__scheduled_test_create` | Yes | OW | Yes | — | — | — | Outside OAuth scope |
| `scheduled-test.update` | `core_exam_prep__scheduled_test_update` | Yes | OW | Yes | — | — | — | Outside OAuth scope |
| `scheduled-test.cancel` | `core_exam_prep__scheduled_test_cancel` | Yes | OW | Yes | — | — | — | Outside OAuth scope |
| `scheduled-test.restore` | `core_exam_prep__scheduled_test_restore` | Yes | OW | Yes | — | — | — | Outside OAuth scope |
| `scheduled-test.complete` | `core_exam_prep__scheduled_test_complete` | Yes | OW | Yes | — | — | — | Outside OAuth scope |
| `scheduled-test.reopen` | `core_exam_prep__scheduled_test_reopen` | Yes | OW | Yes | — | — | — | Outside OAuth scope |
| `scheduled-test.delete` | `core_exam_prep__scheduled_test_delete` | Yes | OW | Yes | — | — | — | Outside OAuth scope |
| `test-record.create` | `core_exam_prep__test_record_create` | Yes | OW | Yes | — | — | — | Outside OAuth scope |
| `test-record.update` | `core_exam_prep__test_record_update` | Yes | OW | Yes | — | — | — | Outside OAuth scope |
| `test-record.delete` | `core_exam_prep__test_record_delete` | Yes | OW | Yes | — | — | — | Outside OAuth scope |
| `exam.get-context` | `core_exam_prep__exam_get_context` | Yes | OR | Yes | Yes | Yes | Yes | Visible |
| `exam.get-subject-recommendations` | `core_exam_prep__exam_get_subject_recommendations` | Yes | OR | Yes | Yes | — | — | Outside OAuth scope |
| `subject.update-settings` | `core_exam_prep__subject_update_settings` | Yes | OW | Yes | — | — | — | Outside OAuth scope |
| `exam.get-weak-topics` | `core_exam_prep__exam_get_weak_topics` | Yes | OR | Yes | Yes | Yes | Yes | Visible |
| `subject.get-progress` | `core_exam_prep__subject_get_progress` | Yes | OR | Yes | Yes | Yes | Yes | Visible |
| `exam.list` | `core_exam_prep__exam_list` | Yes | OR | Yes | Yes | Yes | Yes | Visible |
| `subject.list` | `core_exam_prep__subject_list` | Yes | OR | Yes | Yes | Yes | Yes | Visible |
| `subject.get-context` | `core_exam_prep__subject_get_context` | Yes | OR | Yes | Yes | Yes | Yes | Visible |

## core.mock-tests 1.4.0

| Registered action | MCP tool name | Binding | Permission | Key O/E | Key V | OAuth Read-only | OAuth Read & Write O/E | Reported ChatGPT |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `assessment.create-question` | `core_mock_tests__assessment_create_question` | Yes | OW | Yes | — | — | — | Outside OAuth scope |
| `question.create` | `core_mock_tests__question_create` | Yes | OW | Yes | — | — | — | Outside OAuth scope |
| `question.update` | `core_mock_tests__question_update` | Yes | OW | Yes | — | — | — | Outside OAuth scope |
| `question.delete` | `core_mock_tests__question_delete` | Yes | OW | Yes | — | — | — | Outside OAuth scope |
| `assessment.get-questions` | `core_mock_tests__assessment_get_questions` | Yes | OR | Yes | Yes | Yes | Yes | Absent, stage unresolved |
| `assessment.create` | `core_mock_tests__assessment_create` | Yes | OW | Yes | — | — | Yes | Absent, stage unresolved |
| `assessment.update` | `core_mock_tests__assessment_update` | Yes | OW | Yes | — | — | — | Outside OAuth scope |
| `assessment.rename` | `core_mock_tests__assessment_rename` | Yes | OW | Yes | — | — | — | Outside OAuth scope |
| `assessment.delete` | `core_mock_tests__assessment_delete` | Yes | OW | Yes | — | — | — | Outside OAuth scope |
| `assessment.add-questions` | `core_mock_tests__assessment_add_questions` | Yes | OW | Yes | — | — | — | Outside OAuth scope |
| `assessment.remove-question` | `core_mock_tests__assessment_remove_question` | Yes | OW | Yes | — | — | — | Outside OAuth scope |
| `assessment.reorder-questions` | `core_mock_tests__assessment_reorder_questions` | Yes | OW | Yes | — | — | — | Outside OAuth scope |
| `assessment.publish` | `core_mock_tests__assessment_publish` | Yes | OW | Yes | — | — | — | Outside OAuth scope |
| `assessment.clone` | `core_mock_tests__assessment_clone` | Yes | OW | Yes | — | — | — | Outside OAuth scope |
| `attempt.create` | `core_mock_tests__attempt_create` | Yes | OW | Yes | — | — | Yes | Absent, stage unresolved |
| `attempt.record-answer` | `core_mock_tests__attempt_record_answer` | Yes | OW | Yes | — | — | Yes | Absent, stage unresolved |
| `attempt.record-answers` | `core_mock_tests__attempt_record_answers` | Yes | OW | Yes | — | — | Yes | Absent, stage unresolved |
| `attempt.submit` | `core_mock_tests__attempt_submit` | Yes | OW | Yes | — | — | Yes | Absent, stage unresolved |
| `attempt.abandon` | `core_mock_tests__attempt_abandon` | Yes | OW | Yes | — | — | — | Outside OAuth scope |
| `attempt.get-analysis` | `core_mock_tests__attempt_get_analysis` | Yes | OR | Yes | Yes | Yes | Yes | Absent, stage unresolved |
| `assessment.get-weak-topics` | `core_mock_tests__assessment_get_weak_topics` | Yes | OR | Yes | Yes | Yes | Yes | Absent, stage unresolved |
| `assessment.list` | `core_mock_tests__assessment_list` | Yes | OR | Yes | Yes | Yes | Yes | Absent, stage unresolved |
| `attempt.list` | `core_mock_tests__attempt_list` | Yes | OR | Yes | Yes | Yes | Yes | Absent, stage unresolved |
| `question.list` | `core_mock_tests__question_list` | Yes | OR | Yes | Yes | Yes | Yes | Absent, stage unresolved |

## Phase II proposed action authorization

**Status: revised proposal for final approval.** The preceding tables describe current behavior. The following tables classify the same 68 declarations against the [architecture proposal](./human-agent-capability-architecture.md). Permissions are the current manifest keys. New contracts also require a trusted binding, live workspace role, installation grants, accepted credential scope and authorization for the concrete resources. This applies to scoped developer keys as well as OAuth.

**Web** means a native entry point. **Equivalent** means the web interface uses another query or sequence for the same outcome. **Target MCP** uses **R** for a granted read capability under either mode, **AR** for authorized author-only data under the authoring profile or an explicit author-read grant for an author-qualified OWNER or EDITOR, **W** for a selected write group and write-capable role, and **P** for a standing, explicit private-practice or authorized unchanged-workspace publication capability, **C** for a distinct capability plus case-specific human confirmation, and **T** for a separately consented practice-only candidate capability under review. **Web only** describes the target for new agent grants. Existing OAuth and developer-key compatibility is handled by a frozen legacy profile. Compatible equivalent operations use the same semantic capability major with no re-consent. Material expansions require an explicit new grant. **Composite** preserves an operation through a typed grouped command, with eligible legacy bindings retained during transition.

### Goals & Paths, 5 declarations

All actions stay paused. These classifications confer no access. [Manifest](../../lib/tools/definitions/goals-paths/manifest.ts)

| Source action | Capability | Effect / permission | Scope and consequence | Web | Target MCP |
| --- | --- | --- | --- | --- | --- |
| `arc.create` | Goals planning | Mutate / OW | New workspace arc | Paused | Paused |
| `arc.check-in` | Goals progress | Mutate / OW | Authorized arc and attributable check-in history | Paused | Paused |
| `arc.set-status` | Goals lifecycle | Mutate / OW | Authorized arc, state transition and history | Paused | Paused |
| `arc.update` | Goals planning | Mutate / OW | Authorized arc, ordinary content edit | Paused | Paused |
| `arc.delete` | Destruction | Mutate / OW | Arc and dependent content, destructive. Review lifecycle on reactivation | Paused | Paused |

### Exam Prep, 39 declarations

Study scope includes active workspace and installed Exam Prep origin, including typed ancestry for supplied exam, subject, chapter and topic IDs. Schedules and manual records also require the acting learner's ownership. [Manifest](../../lib/tools/definitions/exam-prep/manifest.ts) · [Agent guards](../../lib/tools/agent-action-access.ts)

| Source action | Capability | Effect / permission | Scope and consequence | Web | Target MCP |
| --- | --- | --- | --- | --- | --- |
| `exam.create` | Study content | Mutate / OW | New exam in active installation | Yes | W |
| `exam.update` | Study content | Mutate / OW | Eligible exam and current content | Yes | W |
| `exam.update-settings` | Exam configuration | Mutate / OW | Exam metadata and planning rules. Keep access flags in separately authorized Settings | Yes | W for safe fields only |
| `exam.delete` | Study destruction | Mutate / OW | Exam and exclusive descendants. Protect shared and hidden resources | Yes | Web only |
| `subject.create` | Syllabus authoring | Mutate / OW | New subject, optionally linked to a permitted exam | Yes | W |
| `exam.attach-subject` | Syllabus organization | Mutate / OW | Eligible exam and reusable subject, adds one edge | Yes | W, including composite |
| `exam.detach-subject` | Syllabus organization | Mutate / OW | Existing eligible edge, reversible. Preserve the shared subject and syllabus | No native caller found | W, including composite |
| `exam.reorder-subjects` | Syllabus organization | Mutate / OW | Exam and its permitted subject roster, ordering only | Yes | W via composite |
| `chapter.create` | Syllabus authoring | Mutate / OW | Authorized subject and new child. Shared subject edits affect its other uses | Yes | W, including composite |
| `topic.create` | Syllabus authoring | Mutate / OW | Authorized chapter and new child, typed parentage | Yes | W, including composite |
| `chapter.update` | Syllabus authoring | Mutate / OW | Chapter and its permitted study context | Yes | W, including composite |
| `chapter.delete` | Study destruction | Mutate / OW | Chapter and affected descendants. Enforce shared and hidden resource rules | Yes | Web only |
| `topic.update` | Syllabus authoring | Mutate / OW | Topic and permitted parent | Yes | W, including composite |
| `topic.delete` | Study destruction | Mutate / OW | Topic and dependent learning state | Yes | Web only |
| `chapter.reorder` | Syllabus organization | Mutate / OW | Subject and authorized chapter roster | Yes | W via composite |
| `topic.reorder` | Syllabus organization | Mutate / OW | Chapter and authorized topic roster | Yes | W via composite |
| `topic.set-progress` | Learner progress | Mutate / OW | Own progress for visible topic, overwrite checked against current state | Yes | W |
| `topic.set-learning` | Learner progress | Mutate / OW | Own learning status for visible topic | Yes | W |
| `topic.record-revision` | Learner progress | Mutate / OW | Own revision event for visible topic. Deduplicate retries | Yes | W |
| `topic.record-practice` | Learner progress | Mutate / OW | Own practice event for visible topic. Deduplicate retries | Yes | W |
| `topic.record-test` | Learner evidence | Mutate / OW | Own topic test event, manual provenance. Cannot set official grades | Yes | W |
| `scheduled-test.create` | Test scheduling | Mutate / OW | Own schedule and eligible exam/subject/chapter scope | Yes | W |
| `scheduled-test.update` | Test scheduling | Mutate / OW | Own schedule and optional eligible linked assessment | Yes | W |
| `scheduled-test.cancel` | Test scheduling | Mutate / OW | Own schedule, reversible. Cannot cancel a timed attempt | Yes | W |
| `scheduled-test.restore` | Test scheduling | Mutate / OW | Own canceled schedule. Recheck current scope | Yes | W |
| `scheduled-test.complete` | Scheduling and evidence | Mutate / OW | Own schedule and any linked manual evidence. Preserve official grades | Yes | W with both applicable capabilities |
| `scheduled-test.reopen` | Scheduling and evidence | Mutate / OW | Own completed schedule. Recheck dependencies and manual-evidence effects | Yes | W with both applicable capabilities |
| `scheduled-test.delete` | Schedule destruction | Mutate / OW | Own schedule and associated planning history or links | Yes | Web only |
| `test-record.create` | Manual test records | Mutate / OW | Own manual evidence for eligible study context. Distinct from official grading | Yes | W |
| `test-record.update` | Manual test records | Mutate / OW | Own manual record and context, attributable correction | Yes | W |
| `test-record.delete` | Evidence destruction | Mutate / OW | Own manual record and affected rollups | Yes | Web only |
| `exam.get-context` | Study discovery | Read / OR | Visible exam and bounded syllabus. Filter hidden branches | Equivalent | R |
| `exam.get-subject-recommendations` | Study recommendations | Computation with saved run / OR, manifest declares write footprint | Eligible exam and subjects. Observed handler persists a run result. Review effect and retention | Equivalent | Hold, then R only under verified read contract |
| `subject.update-settings` | Progress policy | Mutate / OW | Authorized subject targets, changes derived progress expectations | Yes | W, separate progress-policy consent |
| `exam.get-weak-topics` | Study and evidence discovery | Read / OR | Eligible exam and visible progress/evidence. Apply result-release rules | Equivalent | R |
| `subject.get-progress` | Progress discovery | Read / OR | Visible subject and permitted own progress/evidence | Equivalent | R |
| `exam.list` | Study discovery | Read / OR | Bounded visible exams for installation | Equivalent | R |
| `subject.list` | Study discovery | Read / OR | Bounded visible subjects, optional eligible exam | Equivalent | R |
| `subject.get-context` | Study discovery | Read / OR | Visible subject and eligible descendants under typed ancestry | Equivalent | R |

### Mock Tests, 24 declarations

Private drafts and authored questions require eligible workspace, installation, resource visibility and canonical bank/paper access. Candidate rights are separate from author and publisher rights. Cross-workspace clone and shared practice require explicit source and destination policy. [Manifest](../../lib/tools/definitions/mock-tests/manifest.ts) · [Assessment lifecycle](./product-and-architecture.md#canonical-assessment-lifecycle)

| Source action | Capability | Effect / permission | Scope and consequence | Web | Target MCP |
| --- | --- | --- | --- | --- | --- |
| `assessment.create-question` | Bank and draft authoring | Mutate / OW | Eligible draft and new bank item, one atomic allocation. Preserve history and validate context/assets | Yes | W via composite with both capabilities |
| `question.create` | Bank authoring | Mutate / OW | New workspace bank item and authorized references. Protect keys and grading inputs | Yes | W, single or batch |
| `question.update` | Bank authoring | Mutate / OW | Editable item and authorized targets. Preserve historical version and response option references | Yes | W |
| `question.delete` | Bank archive | Mutate / OW | Archives item and changes reuse availability. Preserve historical references | Yes | Web only |
| `assessment.get-questions` | Paper author review | Read / OR | Current roster includes stems and options without solutions. Proposed scope uses bounded author projection | Equivalent | AR via draft read |
| `assessment.create` | Draft authoring | Mutate / OW | New draft, private by default in proposed contract. Remove mixed audience fields | Yes | W with safe schema |
| `assessment.update` | Draft configuration | Mutate / OW | Eligible working revision, rules and study context. Audience/cloning require separate scope | Yes | W with safe schema |
| `assessment.rename` | Draft authoring | Mutate / OW | Non-archived working record and revision. Preserve snapshot title | Yes | W via draft update |
| `assessment.delete` | Assessment archive/removal | Mutate / OW | Assessment availability. Current archive checks active attempts and preserves history | Yes | Web only |
| `assessment.add-questions` | Paper assembly | Mutate / OW | Draft, eligible bank items and section/mark allocations. Check order and revision | Yes | W via composite or compatible small edit |
| `assessment.remove-question` | Paper assembly | Mutate / OW | Working allocation removal, preserving bank item and snapshots | Yes | W via composite |
| `assessment.reorder-questions` | Paper assembly | Mutate / OW | Working roster and expected revision. Published attempt order stays pinned | Yes | W via composite |
| `assessment.publish` | Publication | Mutate / OW | Exact draft revision and immutable result policy. Private practice stays private, and workspace publication keeps its authorized audience. Audience expansion is a distinct command | Yes | P for private practice or authorized unchanged workspace audience. C for separate audience expansion or protected policy relaxation |
| `assessment.clone` | Draft derivation | Mutate / OW | Eligible source and destination, respects clone/solution/held-result policy. New private draft | Yes | W with separate opt-in, after source review |
| `attempt.create` | Candidate participation | Mutate / OW | Eligible learner, timed admission and published version. Require candidate readiness | Yes | Candidate-native for independent exams. T is a future option after server-side practice mode and readiness are enforceable |
| `attempt.record-answer` | Candidate participation | Mutate / OW | Own active attempt and pinned item, revision and deadline | Yes | Candidate-native for independent exams. T may cover own bounded practice answers |
| `attempt.record-answers` | Candidate participation | Mutate / OW | Own active attempt, bounded answer batch, atomic save at expected revision | Yes | Candidate-native for independent exams. T may cover own revisioned practice batches |
| `attempt.submit` | Candidate participation | Mutate / OW | Own active attempt, freeze acknowledged responses and queue durable grading. Final transition | Yes | Candidate-native for independent exams. T needs distinct explicit own-practice submit authority |
| `attempt.abandon` | Candidate participation | Mutate / OW | Own active attempt. Final transition and candidate control | Yes | Candidate-native at launch. Future T would require explicit own-practice termination authority |
| `attempt.get-analysis` | Released analysis | Read / OR | Own eligible result, policy-filtered details and solutions. Honor shared practice limits | Yes | R under released-analysis scope |
| `assessment.get-weak-topics` | Released analysis | Read / OR | Own eligible released evidence and visible learning targets | Equivalent | R under released-analysis scope |
| `assessment.list` | Assessment discovery | Read / OR | Bounded visible assessment metadata. Keep candidate identifiers and protected roster out | Equivalent | R |
| `attempt.list` | Candidate history and analytics | Read / OR | Current list can include active status. New analytics projection limits results to own released records without answers | Equivalent | R for released-only projection. Independent active history stays candidate-side. Consider an explicit practice-only summary |
| `question.list` | Bank discovery | Read / OR | Bounded authored summaries. Full editable data uses a separate contract | Equivalent | R |

The proposal describes additional read, batch, link and confirmation contracts in its [high-level operations](./human-agent-capability-architecture.md#5-high-level-operation-contracts).

New proposed contracts use the same policy as the existing primitives. `question.create-batch`, `assessment.create-with-questions`, `assessment.apply-paper-changes`, `syllabus.apply` and `progress.apply` are W under the applicable semantic grants and item-level predicates. `assessment.validate` and `assessment.get-draft` are AR. `assessment.get-launch-url` is R only for its eligible audience and approved link disclosure. Named-recipient sharing, audience expansion and public or unlisted distribution are C. These are proposed contracts outside the 68 current declarations. [Publication and sharing](./human-agent-capability-architecture.md#publication-and-sharing) · [High-level contracts](./human-agent-capability-architecture.md#5-high-level-operation-contracts)
