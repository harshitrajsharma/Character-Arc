// @ts-expect-error Bun supplies this module at test runtime.
import { describe, expect, mock, test } from "bun:test"
import * as React from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { renderToStaticMarkup } from "react-dom/server"
import type { ExamDetail } from "@/lib/tools/definitions/exam-prep/repository"
import type { SettingsNavigationActions } from "@/components/settings/settings-provider"

const savedPayloads: unknown[] = []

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
mock.module("@/lib/tools/exam-prep/native-exam-settings", () => ({
  saveNativeExamSettings: async (params: unknown) => {
    savedPayloads.push(params)
    return { runId: "run-1", examId: "00000000-0000-4000-8000-000000000001" }
  },
}))

const { ExamSettingsForm, examSettingsSections } = await import(
  "@/components/tools/exam-prep/exam-settings-form"
)
const { ExamDetailsDialogBody } = await import(
  "@/components/tools/exam-prep/exam-details-dialog"
)
const { ExamDatePicker } = await import(
  "@/components/tools/exam-prep/exam-date-picker"
)
const { SettingsLearning } = await import(
  "@/components/settings/settings-learning"
)
const { updateExamSettingsAction } = await import(
  "@/lib/tools/exam-prep/actions/create-actions"
)
const { parseSafeHttpUrl } = await import("@/lib/tools/exam-prep/official-url")

function makeExam(overrides: Partial<ExamDetail> = {}): ExamDetail {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    title: "Competitive Exam 2027",
    summary: "Core exam preparation roadmap",
    examCode: "EXAM-2027",
    expectedStartDate: "2027-02-06",
    expectedEndDate: "2027-02-14",
    officialStartAt: null,
    officialEndAt: null,
    scheduleStatus: "confirmed",
    targetMarks: 80,
    targetRank: 150,
    conductingBody: "Examination Board",
    durationMinutes: 180,
    totalMarks: 100,
    officialUrl: "https://example.com/exam",
    scoringRules: { correctMarks: 2, incorrectMarks: -0.66, unansweredMarks: 0 },
    timezone: null,
    patternVersion: 1,
    metadata: {},
    body: null,
    visibility: "private",
    allowAgentAccess: false,
    schemaVersion: 1,
    originToolInstallationId: "00000000-0000-4000-8000-000000000020",
    revision: 1,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    lifecycleStatus: "active",
    progressPercent: 40,
    lastActivityAt: null,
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

describe("Exam settings accordion, controlled dates, and server validation", () => {
  test("renders all 5 exam options as collapsed toggleable accordion triggers by default and preserves Subjects navigation", () => {
    const exam = makeExam()
    const queryClient = new QueryClient({
      defaultOptions: { queries: { staleTime: Infinity } },
    })
    queryClient.setQueryData(
      ["settings-exam", "alex@example.com", "study-prep", exam.id],
      { exam, editable: true }
    )
    queryClient.setQueryData(["settings-exams", "alex@example.com", "study-prep"], [
      { id: exam.id, title: exam.title },
    ])

    const html = renderToStaticMarkup(
      <QueryClientProvider client={queryClient}>
        <SettingsLearning
          destination={{ kind: "exam", examId: exam.id }}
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

    for (const section of examSettingsSections) {
      expect(html).toContain(section.label.replace("&", "&amp;"))
    }
    expect(html).toContain("Subjects")
    expect(html).toContain("Feb 6, 2027")
    expect(html).toContain("Confirmed")
    // Closed accordion panels do not mount inputs while collapsed.
    expect(html).not.toContain('id="target-marks"')
    expect(html).not.toContain('id="exam-title"')
  })

  test("renders Goals & Timeline inline with corrected Exam Date labels and readable schedule status", () => {
    const html = renderToStaticMarkup(
      <ExamSettingsForm
        workspaceSlug="study-prep"
        exam={makeExam()}
        initialSection="preparation"
        editable
        scope="exam:e1"
        onDraft={() => {}}
        onSaved={() => {}}
        onSaveFailure={() => {}}
      />
    )

    expect(html).toContain("Target Score")
    expect(html).toContain("Target Rank")
    expect(html).toContain("Schedule Status")
    expect(html).toContain(">Confirmed<")
    expect(html).not.toContain(">CONFIRMED<")
    expect(html).toContain("Expected Exam Date")
    expect(html).toContain("Exam Window End")
    expect(html).not.toContain("Preparation Start")
    expect(html).toContain('value="2027-02-06"')
    expect(html).toContain('value="2027-02-14"')
    expect(html).toContain("Feb 6, 2027")
    expect(html).toContain("Feb 14, 2027")
  })

  test("renders Agent & Privacy readable visibility label and supports controlled ExamDatePicker", () => {
    const accessHtml = renderToStaticMarkup(
      <ExamSettingsForm
        workspaceSlug="study-prep"
        exam={makeExam({ visibility: "workspace" })}
        initialSection="access"
        editable
        scope="exam:e1"
        onDraft={() => {}}
        onSaved={() => {}}
        onSaveFailure={() => {}}
      />
    )
    expect(accessHtml).toContain(">Workspace<")
    expect(accessHtml).not.toContain(">WORKSPACE<")

    const controlledHtml = renderToStaticMarkup(
      <ExamDatePicker
        id="controlled-date"
        name="expectedStartDate"
        value="2027-05-20"
        onValueChange={() => {}}
      />
    )
    expect(controlledHtml).toContain('value="2027-05-20"')
    expect(controlledHtml).toContain("May 20, 2027")

    const clearedHtml = renderToStaticMarkup(
      <ExamDatePicker
        id="cleared-date"
        name="expectedStartDate"
        value=""
        placeholder="Select exam date"
        onValueChange={() => {}}
      />
    )
    expect(clearedHtml).toContain('value=""')
    expect(clearedHtml).toContain("Select exam date")
  })

  test("updateExamSettingsAction validates impossible dates, inverted ranges, and preserves 0 targetMarks & trimmed optionals", async () => {
    savedPayloads.length = 0

    const buildFormData = (overrides: Record<string, string> = {}) => {
      const fd = new FormData()
      fd.set("workspaceSlug", "study-prep")
      fd.set("examId", "00000000-0000-4000-8000-000000000001")
      fd.set("idempotencyKey", "00000000-0000-4000-8000-000000000099")
      fd.set("title", "Competitive Exam 2027")
      fd.set("summary", "Roadmap")
      fd.set("examCode", "  EXAM-27  ")
      fd.set("conductingBody", " ")
      fd.set("targetMarks", "0")
      fd.set("targetRank", "120")
      fd.set("scheduleStatus", "CONFIRMED")
      fd.set("expectedStartDate", "2027-02-06")
      fd.set("expectedEndDate", "2027-02-14")
      fd.set("patternVersion", "1")
      fd.set("durationMinutes", "180")
      fd.set("totalMarks", "100")
      fd.set("officialUrl", "  https://example.com/exam  ")
      fd.set("correctMarks", "2")
      fd.set("incorrectMarks", "-0.66")
      fd.set("unansweredMarks", "0")
      fd.set("allowAgentAccess", "off")
      fd.set("visibility", "WORKSPACE")
      for (const [k, v] of Object.entries(overrides)) {
        fd.set(k, v)
      }
      return fd
    }

    const okResult = await updateExamSettingsAction(
      { status: "idle", message: "" },
      buildFormData()
    )
    expect(okResult.status).toBe("success")
    expect(savedPayloads).toHaveLength(1)
    expect(savedPayloads[0]).toMatchObject({
      settings: {
        examCode: "EXAM-27",
        conductingBody: null,
        targetMarks: 0,
        targetRank: 120,
        expectedStartDate: "2027-02-06",
        expectedEndDate: "2027-02-14",
        officialUrl: "https://example.com/exam",
      },
    })

    const impossibleDateResult = await updateExamSettingsAction(
      { status: "idle", message: "" },
      buildFormData({ expectedStartDate: "2027-02-30" })
    )
    expect(impossibleDateResult.status).toBe("error")
    expect(impossibleDateResult.fieldErrors?.expectedStartDate?.length).toBe(1)

    const invertedRangeResult = await updateExamSettingsAction(
      { status: "idle", message: "" },
      buildFormData({
        expectedStartDate: "2027-02-14",
        expectedEndDate: "2027-02-06",
      })
    )
    expect(invertedRangeResult.status).toBe("error")
    expect(invertedRangeResult.fieldErrors?.expectedEndDate).toEqual([
      "Window end date cannot be earlier than the expected exam date.",
    ])

    const javascriptUrlResult = await updateExamSettingsAction(
      { status: "idle", message: "" },
      buildFormData({ officialUrl: "javascript:alert(1)" })
    )
    expect(javascriptUrlResult.status).toBe("error")
    expect(javascriptUrlResult.fieldErrors?.officialUrl).toEqual([
      "Use an http:// or https:// URL.",
    ])
  })

  test("disables Switch and Select controls for read-only viewers and blocks non-http(s) officialUrl links in ExamDetailsDialogContent", () => {
    const readOnlyAccessHtml = renderToStaticMarkup(
      <ExamSettingsForm
        workspaceSlug="study-prep"
        exam={makeExam()}
        initialSection="access"
        editable={false}
        scope="exam:e1"
        onDraft={() => {}}
        onSaved={() => {}}
        onSaveFailure={() => {}}
      />
    )
    expect(readOnlyAccessHtml).toMatch(
      /role="switch"[^>]*aria-disabled="true"/
    )
    expect(readOnlyAccessHtml).toMatch(
      /<button[^>]*data-disabled=""[^>]*disabled=""[^>]*id="exam-visibility"/
    )

    const readOnlyPrepHtml = renderToStaticMarkup(
      <ExamSettingsForm
        workspaceSlug="study-prep"
        exam={makeExam()}
        initialSection="preparation"
        editable={false}
        scope="exam:e1"
        onDraft={() => {}}
        onSaved={() => {}}
        onSaveFailure={() => {}}
      />
    )
    expect(readOnlyPrepHtml).toMatch(
      /<button[^>]*data-disabled=""[^>]*disabled=""[^>]*id="schedule-status"/
    )

    expect(parseSafeHttpUrl("javascript:alert(1)")).toBeNull()
    expect(parseSafeHttpUrl("data:text/html,<script>")).toBeNull()
    expect(parseSafeHttpUrl("  https://example.com/exam  ")).toBe(
      "https://example.com/exam"
    )

    const unsafeDetailsHtml = renderToStaticMarkup(
      <ExamDetailsDialogBody
        exam={{
          ...makeExam(),
          officialUrl: "javascript:alert(1)",
        }}
      />
    )
    expect(unsafeDetailsHtml).not.toContain("Open official website")
    expect(unsafeDetailsHtml).not.toContain("javascript:alert(1)")

    const safeDetailsHtml = renderToStaticMarkup(
      <ExamDetailsDialogBody
        exam={{
          ...makeExam(),
          officialUrl: "https://example.com/exam",
        }}
      />
    )
    expect(safeDetailsHtml).toContain("Open official website")
    expect(safeDetailsHtml).toContain('href="https://example.com/exam"')
  })
})
