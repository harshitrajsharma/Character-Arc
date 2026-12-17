// @ts-expect-error Bun supplies this module at test runtime.
import { describe, expect, mock, test } from "bun:test"
import * as React from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { renderToStaticMarkup } from "react-dom/server"
import type { SettingsNavigationActions } from "@/components/settings/settings-provider"
import type { SubjectWithRelations } from "@/types/progressapp/domain"

const executedToolCalls: unknown[] = []

mock.module("server-only", () => ({}))
mock.module("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
  usePathname: () => "/workspace/study-prep",
  useSearchParams: () => new URLSearchParams(),
  redirect: () => {
    throw new Error("redirect")
  },
  notFound: () => {
    throw new Error("notFound")
  },
}))
mock.module("next/cache", () => ({
  revalidatePath: () => {},
}))
mock.module("@/lib/tools/definitions/exam-prep/action-context", () => ({
  ExamPrepActionContextError: class ExamPrepActionContextError extends Error {},
  getExamPrepActionContext: async () => ({
    workspaceId: "00000000-0000-4000-8000-000000000010",
    installationId: "00000000-0000-4000-8000-000000000020",
    userId: "00000000-0000-4000-8000-000000000030",
    role: "OWNER",
  }),
  getExamPrepWriteContext: async () => ({
    workspaceId: "00000000-0000-4000-8000-000000000010",
    installationId: "00000000-0000-4000-8000-000000000020",
    userId: "00000000-0000-4000-8000-000000000030",
    role: "OWNER",
  }),
}))
mock.module("@/lib/tools/execute-tool-action", () => ({
  executeToolAction: async (params: unknown) => {
    executedToolCalls.push(params)
    return { runId: "run-1", data: {} }
  },
}))

const {
  SubjectSettingsForm,
  applySubjectPolicyEdit,
  draftToPolicy,
  getClientErrors,
  getSubjectFieldLocation,
  policyToDraft,
  subjectSectionSummary,
  subjectSettingsSections,
} = await import(
  "@/components/tools/exam-prep/subjects/settings/subject-settings-form"
)
const { ProgressCalculatorExplainer } = await import(
  "@/components/tools/exam-prep/subjects/settings/progress-calculator-explainer"
)
const { SettingsLearning } = await import(
  "@/components/settings/settings-learning"
)
const { updateSubjectSettingsAction } = await import(
  "@/lib/tools/exam-prep/actions/subject-actions"
)

const EXAM_ID = "00000000-0000-4000-8000-000000000001"
const SUBJECT_ID = "00000000-0000-4000-8000-000000000002"

function makeSubject(
  overrides: Partial<SubjectWithRelations> = {}
): SubjectWithRelations {
  return {
    id: SUBJECT_ID,
    name: "Operating Systems",
    weightage: 15,
    expectedMarks: 15,
    foundationLevel: "Moderate",
    overallProgress: 42,
    learningProgress: 60,
    revisionProgress: 35,
    practiceProgress: 40,
    testProgress: 25,
    position: 0,
    userId: "00000000-0000-4000-8000-000000000030",
    createdAt: new Date("2026-12-01T00:00:00.000Z"),
    updatedAt: new Date("2026-12-01T00:00:00.000Z"),
    chapterCount: 6,
    topicCount: 28,
    progressPolicy: {
      revisionTarget: 3,
      practiceTarget: 3,
      highYieldRevisionTarget: 5,
      highYieldPracticeTarget: 5,
      chapterTestTarget: 1,
      subjectTestTarget: 1,
    },
    chapters: [],
    tests: [],
    mockTests: [],
    ...overrides,
  }
}

const noopActions: SettingsNavigationActions = {
  navigate: () => {},
  back: () => {},
  close: () => {},
  reportDraft: () => {},
  continueEditing: () => {},
  discardAndContinue: () => {},
  beginSaveAndContinue: () => null,
  cancelSaveAndContinueValidation: () => {},
  completeSave: () => {},
  failSave: () => {},
}

describe("Subject settings inline accordion, live preview, validation, and actions", () => {
  test("renders all 4 subject sections as collapsed toggleable accordion triggers without intermediate drill-down rows", () => {
    const subject = makeSubject()
    const queryClient = new QueryClient({
      defaultOptions: { queries: { staleTime: Infinity } },
    })
    queryClient.setQueryData(
      ["settings-subject", "alex@example.com", "study-prep", EXAM_ID, SUBJECT_ID],
      { subject, editable: true }
    )
    queryClient.setQueryData(
      ["settings-subjects", "alex@example.com", "study-prep", EXAM_ID],
      [{ id: SUBJECT_ID, title: subject.name }]
    )

    const html = renderToStaticMarkup(
      <QueryClientProvider client={queryClient}>
        <SettingsLearning
          destination={{
            kind: "subject",
            examId: EXAM_ID,
            subjectId: SUBJECT_ID,
          }}
          workspaceSlug="study-prep"
          navigate={noopActions.navigate}
          onTitle={() => {}}
          onDraft={() => {}}
          onSaved={() => {}}
          onSaveFailure={() => {}}
          viewerKey="alex@example.com"
        />
      </QueryClientProvider>
    )

    expect(html).toContain("Operating Systems")
    expect(html).toContain("6 chapters · 28 topics")
    for (const section of subjectSettingsSections) {
      expect(html).toContain(section.label.replace("&", "&amp;"))
    }
    expect(html).toContain('data-slot="accordion"')
    expect(html).toContain("3 revisions · 3 practice sessions")
    expect(html).toContain("5 revisions · 5 practice sessions")
    expect(html).toContain("1 per chapter · 1 full-subject")
    expect(html).toContain("25% Learn · 30% Revise · 30% Practice · 15% Test")
    // Closed accordion panels do not mount inputs while collapsed.
    expect(html).not.toContain('id="revision-target"')
    expect(html).not.toContain('id="high-yield-revision-target"')
    expect(html).not.toContain('id="chapter-test-target"')
    expect(html).not.toContain('id="algorithm-explainer-title"')
  })

  test("deep-link section prop pre-opens the matching accordion panel while preserving subject identity", () => {
    const subject = makeSubject()
    const queryClient = new QueryClient({
      defaultOptions: { queries: { staleTime: Infinity } },
    })
    queryClient.setQueryData(
      ["settings-subject", "alex@example.com", "study-prep", EXAM_ID, SUBJECT_ID],
      { subject, editable: true }
    )

    const deepLinkHtml = renderToStaticMarkup(
      <QueryClientProvider client={queryClient}>
        <SettingsLearning
          destination={{
            kind: "subject",
            examId: EXAM_ID,
            subjectId: SUBJECT_ID,
            section: "tests",
          }}
          workspaceSlug="study-prep"
          navigate={noopActions.navigate}
          onTitle={() => {}}
          onDraft={() => {}}
          onSaved={() => {}}
          onSaveFailure={() => {}}
          viewerKey="alex@example.com"
        />
      </QueryClientProvider>
    )

    expect(deepLinkHtml).toContain("Operating Systems")
    expect(deepLinkHtml).toContain("6 chapters · 28 topics")
    expect(deepLinkHtml).toContain('id="chapter-test-target"')
    expect(deepLinkHtml).toContain('id="subject-test-target"')
    expect(deepLinkHtml).not.toContain('id="revision-target"')

    // Loading state resolves title to subject name (or "Subject") rather than section label.
    const loadingWithListCache = new QueryClient({
      defaultOptions: { queries: { staleTime: Infinity } },
    })
    loadingWithListCache.setQueryData(
      ["settings-subjects", "alex@example.com", "study-prep", EXAM_ID],
      [{ id: SUBJECT_ID, title: "Operating Systems" }]
    )
    const loadingCachedHtml = renderToStaticMarkup(
      <QueryClientProvider client={loadingWithListCache}>
        <SettingsLearning
          destination={{
            kind: "subject",
            examId: EXAM_ID,
            subjectId: SUBJECT_ID,
            section: "tests",
          }}
          workspaceSlug="study-prep"
          navigate={noopActions.navigate}
          onTitle={() => {}}
          onDraft={() => {}}
          onSaved={() => {}}
          onSaveFailure={() => {}}
          viewerKey="alex@example.com"
        />
      </QueryClientProvider>
    )
    expect(loadingCachedHtml).toContain("Loading operating systems…")
    expect(loadingCachedHtml).not.toContain("Loading testing rules…")

    const loadingFallbackHtml = renderToStaticMarkup(
      <QueryClientProvider
        client={
          new QueryClient({
            defaultOptions: { queries: { staleTime: Infinity } },
          })
        }
      >
        <SettingsLearning
          destination={{
            kind: "subject",
            examId: EXAM_ID,
            subjectId: SUBJECT_ID,
            section: "tests",
          }}
          workspaceSlug="study-prep"
          navigate={noopActions.navigate}
          onTitle={() => {}}
          onDraft={() => {}}
          onSaved={() => {}}
          onSaveFailure={() => {}}
          viewerKey="alex@example.com"
        />
      </QueryClientProvider>
    )
    expect(loadingFallbackHtml).toContain("Loading subject…")
    expect(loadingFallbackHtml).not.toContain("Loading testing rules…")

    const standardHtml = renderToStaticMarkup(
      <SubjectSettingsForm
        workspaceSlug="study-prep"
        subject={subject}
        initialSection="standard"
        editable
        scope={`subject:${EXAM_ID}:${SUBJECT_ID}`}
        onDraft={() => {}}
        onSaved={() => {}}
        onSaveFailure={() => {}}
      />
    )
    expect(standardHtml).toContain('id="revision-target"')
    expect(standardHtml).toContain('id="practice-target"')
    expect(standardHtml).not.toContain('id="high-yield-revision-target"')
  })

  test("renders live ProgressCalculatorExplainer preview and dynamic trigger summaries when targets change", () => {
    const customPolicy = {
      revisionTarget: 4,
      practiceTarget: 2,
      highYieldRevisionTarget: 8,
      highYieldPracticeTarget: 6,
      chapterTestTarget: 0,
      subjectTestTarget: 2,
    }
    const subject = makeSubject({ progressPolicy: customPolicy })

    const explainerHtml = renderToStaticMarkup(
      <SubjectSettingsForm
        workspaceSlug="study-prep"
        subject={subject}
        initialSection="explainer"
        editable
        scope={`subject:${EXAM_ID}:${SUBJECT_ID}`}
        onDraft={() => {}}
        onSaved={() => {}}
        onSaveFailure={() => {}}
      />
    )

    expect(explainerHtml).toContain("4 revisions · 2 practice sessions")
    expect(explainerHtml).toContain("8 revisions · 6 practice sessions")
    expect(explainerHtml).toContain("0 per chapter · 2 full-subject")
    expect(explainerHtml).toContain("4 revisions · 2 practice sessions per topic")
    expect(explainerHtml).toContain("8 revisions · 6 practice sessions")
    expect(explainerHtml).toContain("0 test attempts per chapter")
    expect(explainerHtml).toContain("2 full-subject mock tests")

    // Live edit updates previewPolicy and ProgressCalculatorExplainer cleanly.
    const editedDraft = {
      ...policyToDraft(customPolicy),
      revisionTarget: "1",
      practiceTarget: "1",
      chapterTestTarget: "1",
    }
    expect(subjectSectionSummary("standard", editedDraft)).toBe(
      "1 revision · 1 practice session"
    )
    expect(subjectSectionSummary("tests", editedDraft)).toBe(
      "1 per chapter · 2 full-subject"
    )
    const livePreview = draftToPolicy(editedDraft, customPolicy)
    const liveExplainerHtml = renderToStaticMarkup(
      <ProgressCalculatorExplainer policy={livePreview} />
    )
    expect(liveExplainerHtml).toContain(
      "1 revisions · 1 practice sessions per topic"
    )
    expect(liveExplainerHtml).toContain("1 test attempt per chapter")

    // Empty draft falls back safely in explainer without rendering "0 revisions",
    // while trigger summary displays "—" transparently.
    const clearedDraft = { ...editedDraft, revisionTarget: "" }
    expect(subjectSectionSummary("standard", clearedDraft)).toBe(
      "— revisions · 1 practice session"
    )
    expect(draftToPolicy(clearedDraft, customPolicy).revisionTarget).toBe(4)
  })

  test("enforces high-yield >= standard validation, clamps > 100 inputs, and auto-expands collapsed sections on error", () => {
    const initialDraft = policyToDraft({
      revisionTarget: 3,
      practiceTarget: 3,
      highYieldRevisionTarget: 5,
      highYieldPracticeTarget: 5,
      chapterTestTarget: 1,
      subjectTestTarget: 1,
    })

    // Raising standard revisionTarget above highYieldRevisionTarget auto-expands high-yield.
    const raiseRevision = applySubjectPolicyEdit(
      initialDraft,
      {},
      "revisionTarget",
      "6"
    )
    expect(raiseRevision.nextDraft.revisionTarget).toBe("6")
    expect(raiseRevision.newlyInvalidSections).toEqual(["high-yield"])
    expect(getClientErrors(raiseRevision.nextDraft)).toEqual({
      highYieldRevisionTarget: "Use at least the standard target.",
    })
    expect(getSubjectFieldLocation("highYieldRevisionTarget")).toEqual({
      section: "high-yield",
      focusId: "high-yield-revision-target",
    })
    expect(getSubjectFieldLocation("revisionTarget")).toEqual({
      section: "standard",
      focusId: "revision-target",
    })
    expect(getSubjectFieldLocation("chapterTestTarget")).toEqual({
      section: "tests",
      focusId: "chapter-test-target",
    })

    // Raising standard practiceTarget above highYieldPracticeTarget auto-expands high-yield.
    const raisePractice = applySubjectPolicyEdit(
      initialDraft,
      {},
      "practiceTarget",
      "7"
    )
    expect(raisePractice.newlyInvalidSections).toEqual(["high-yield"])
    expect(getClientErrors(raisePractice.nextDraft)).toEqual({
      highYieldPracticeTarget: "Use at least the standard target.",
    })

    // Values > 100 clamp to "100", record "Maximum is 100." feedback, and expand newly invalid sections.
    const clampedEdit = applySubjectPolicyEdit(
      initialDraft,
      {},
      "revisionTarget",
      "125"
    )
    expect(clampedEdit.nextDraft.revisionTarget).toBe("100")
    expect(clampedEdit.nextFeedback.revisionTarget).toBe("Maximum is 100.")
    expect(clampedEdit.newlyInvalidSections).toEqual(["high-yield"])

    // Fractional, empty, and negative values fail client validation cleanly.
    expect(
      getClientErrors({ ...initialDraft, chapterTestTarget: "-1" })
        .chapterTestTarget
    ).toBe("Target cannot be negative.")
    expect(
      getClientErrors({ ...initialDraft, practiceTarget: "0" }).practiceTarget
    ).toBe("Target must be at least 1.")
    expect(
      getClientErrors({ ...initialDraft, subjectTestTarget: "1.5" })
        .subjectTestTarget
    ).toBe("Use a whole number.")
    expect(
      getClientErrors({ ...initialDraft, revisionTarget: "  " }).revisionTarget
    ).toBe("Enter a target.")
  })

  test("updateSubjectSettingsAction validates rules, persists payload, and supports reset round-trip", async () => {
    executedToolCalls.length = 0

    const buildFormData = (overrides: Record<string, string> = {}) => {
      const fd = new FormData()
      fd.set("workspaceSlug", "study-prep")
      fd.set("subjectId", SUBJECT_ID)
      fd.set("revisionTarget", "4")
      fd.set("practiceTarget", "5")
      fd.set("highYieldRevisionTarget", "6")
      fd.set("highYieldPracticeTarget", "7")
      fd.set("chapterTestTarget", "0")
      fd.set("subjectTestTarget", "2")
      for (const [key, value] of Object.entries(overrides)) {
        fd.set(key, value)
      }
      return fd
    }

    const okResult = await updateSubjectSettingsAction(
      { status: "idle" },
      buildFormData()
    )
    expect(okResult.status).toBe("success")
    expect(executedToolCalls).toHaveLength(1)
    expect(executedToolCalls[0]).toMatchObject({
      toolKey: "core.exam-prep",
      actionKey: "subject.update-settings",
      input: {
        subjectId: SUBJECT_ID,
        revisionTarget: 4,
        practiceTarget: 5,
        highYieldRevisionTarget: 6,
        highYieldPracticeTarget: 7,
        chapterTestTarget: 0,
        subjectTestTarget: 2,
      },
    })

    const badHighYield = await updateSubjectSettingsAction(
      { status: "idle" },
      buildFormData({ highYieldRevisionTarget: "2" })
    )
    expect(badHighYield.status).toBe("error")
    expect(badHighYield.fieldErrors?.highYieldRevisionTarget).toEqual([
      "High-yield revisions must be at least the standard revision target.",
    ])

    const overMax = await updateSubjectSettingsAction(
      { status: "idle" },
      buildFormData({ subjectTestTarget: "101" })
    )
    expect(overMax.status).toBe("error")
    expect(overMax.fieldErrors?.subjectTestTarget?.length).toBe(1)
  })

  test("disables inputs in read-only mode (editable=false) while keeping all 4 accordion triggers browsable", () => {
    const subject = makeSubject()
    const html = renderToStaticMarkup(
      <SubjectSettingsForm
        workspaceSlug="study-prep"
        subject={subject}
        initialSection="high-yield"
        editable={false}
        scope={`subject:${EXAM_ID}:${SUBJECT_ID}`}
        onDraft={() => {}}
        onSaved={() => {}}
        onSaveFailure={() => {}}
      />
    )

    for (const section of subjectSettingsSections) {
      expect(html).toContain(section.label.replace("&", "&amp;"))
    }
    expect(html).toMatch(/<fieldset\b[^>]*disabled=""/)
    expect(html).toContain('id="high-yield-revision-target"')
    expect(html).toContain('id="high-yield-practice-target"')
    // Triggers stay interactive so read-only members can inspect rules and explainer.
    expect(html).not.toMatch(/data-slot="accordion-trigger"[^>]*disabled=""/)
  })
})
