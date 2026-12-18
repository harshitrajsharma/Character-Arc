// @ts-expect-error Bun supplies this module in test runs.
import { beforeEach, describe, expect, mock, test } from "bun:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"

const WORKSPACE_ID = "11111111-1111-4111-8111-111111111111"
const INSTALLATION_ID = "22222222-2222-4222-8222-222222222222"
const EXAM_ID = "33333333-3333-4333-8333-333333333333"
const SUBJECT_ID = "44444444-4444-4444-8444-444444444444"

let currentRole: "OWNER" | "EDITOR" | "VIEWER" = "OWNER"
const revalidatePathMock = mock((_path: string, _type?: string) => {})
const executeToolActionMock = mock(async (_args: Record<string, unknown>) => ({
  runId: "run-1",
  status: "succeeded",
  data: { revision: 3 },
}))
const openSettingsMock = mock(() => {})
const routerPushMock = mock((_href: string) => {})
const toastSuccessMock = mock((_msg: string) => {})

class MockActionContextError extends Error {}

mock.module("server-only", () => ({}))
mock.module("next/cache", () => ({
  revalidatePath: revalidatePathMock,
}))
mock.module("next/link", () => ({
  useLinkStatus: () => ({ pending: false }),
  default: ({
    href,
    children,
    ...props
  }: {
    href: string
    children?: React.ReactNode
  } & Record<string, unknown>) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}))
mock.module("next/navigation", () => ({
  useRouter: () => ({ push: routerPushMock, refresh: () => {} }),
  notFound: () => {
    throw new Error("NOT_FOUND")
  },
}))
mock.module("@/components/navigation/breadcrumb-context", () => ({
  useBreadcrumbIntent: () => ({
    begin: () => 1,
    finish: () => {},
  }),
}))
mock.module("@/components/settings/settings-provider", () => ({
  useSettings: () => ({ openSettings: openSettingsMock }),
}))
mock.module("sonner", () => ({
  toast: { success: toastSuccessMock, error: () => {} },
}))
mock.module("@/lib/tools/definitions/exam-prep/action-context", () => ({
  ExamPrepActionContextError: MockActionContextError,
  getExamPrepActionContext: async () => ({
    userId: "user-1",
    workspaceId: WORKSPACE_ID,
    workspaceSlug: "demo-ws",
    installationId: INSTALLATION_ID,
    role: currentRole,
  }),
  getExamPrepWriteContext: async () => {
    if (currentRole === "VIEWER") {
      throw new MockActionContextError(
        "You do not have permission to modify Exam Prep data in this workspace."
      )
    }
    return {
      userId: "user-1",
      workspaceId: WORKSPACE_ID,
      workspaceSlug: "demo-ws",
      installationId: INSTALLATION_ID,
      role: currentRole,
    }
  },
}))
mock.module("@/lib/tools/execute-tool-action", () => ({
  executeToolAction: executeToolActionMock,
}))
mock.module("@/lib/prisma", () => ({
  prisma: {},
}))

const {
  updateSubjectAction,
  detachSubjectAction,
  deleteSubjectAction,
} = await import("@/lib/tools/exam-prep/actions/subject-actions")
const { SubjectCard } = await import(
  "@/components/tools/exam-prep/subjects/subject-card"
)
const { SubjectHeader } = await import(
  "@/components/tools/exam-prep/subjects/subject-header"
)
const { getSubjectOverview } = await import(
  "@/components/tools/exam-prep/subjects/progress-helper"
)

const sampleOverview = getSubjectOverview({
  id: SUBJECT_ID,
  name: "Operating Systems",
  summary: "Processes & scheduling",
  revision: 2,
  weightage: 25,
  expectedMarks: null,
  foundationLevel: "Moderate",
  overallProgress: 0,
  learningProgress: 0,
  revisionProgress: 0,
  practiceProgress: 0,
  testProgress: 0,
  position: 0,
  userId: "",
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  chapters: [],
  tests: [],
  mockTests: [],
})

describe("Subject management server actions & UI parity", () => {
  beforeEach(() => {
    currentRole = "OWNER"
    revalidatePathMock.mockClear()
    executeToolActionMock.mockClear()
    openSettingsMock.mockClear()
    routerPushMock.mockClear()
    toastSuccessMock.mockClear()
  })

  test("updateSubjectAction, detachSubjectAction, and deleteSubjectAction invoke tools, revalidate paths, and handle VIEWER errors", async () => {
    const updateRes = await updateSubjectAction({
      workspaceSlug: "demo-ws",
      examId: EXAM_ID,
      subjectId: SUBJECT_ID,
      title: "  Operating Systems II  ",
      summary: "Updated notes",
      weightage: 35,
      expectedRevision: 2,
    })
    expect(updateRes).toEqual({ ok: true, revision: 3 })
    expect(executeToolActionMock).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceId: WORKSPACE_ID,
        installationId: INSTALLATION_ID,
        toolKey: "core.exam-prep",
        actionKey: "subject.update",
        input: {
          subjectId: SUBJECT_ID,
          examId: EXAM_ID,
          title: "Operating Systems II",
          summary: "Updated notes",
          weightage: 35,
          expectedRevision: 2,
        },
      })
    )
    expect(revalidatePathMock.mock.calls.map((c: unknown[]) => c[0])).toEqual([
      "/workspace/demo-ws",
      "/workspace/demo-ws/exam-prep",
      `/workspace/demo-ws/exam-prep/${EXAM_ID}`,
      `/workspace/demo-ws/exam-prep/${EXAM_ID}/subjects/${SUBJECT_ID}`,
    ])

    revalidatePathMock.mockClear()
    executeToolActionMock.mockClear()

    const detachRes = await detachSubjectAction({
      workspaceSlug: "demo-ws",
      examId: EXAM_ID,
      subjectId: SUBJECT_ID,
    })
    expect(detachRes).toEqual({ ok: true })
    expect(executeToolActionMock).toHaveBeenCalledWith(
      expect.objectContaining({
        actionKey: "exam.detach-subject",
        input: { examId: EXAM_ID, subjectId: SUBJECT_ID },
      })
    )
    expect(revalidatePathMock.mock.calls.map((c: unknown[]) => c[0])).toEqual([
      "/workspace/demo-ws",
      "/workspace/demo-ws/exam-prep",
      `/workspace/demo-ws/exam-prep/${EXAM_ID}`,
    ])

    revalidatePathMock.mockClear()
    executeToolActionMock.mockClear()

    const deleteRes = await deleteSubjectAction({
      workspaceSlug: "demo-ws",
      examId: EXAM_ID,
      subjectId: SUBJECT_ID,
      expectedRevision: 3,
    })
    expect(deleteRes).toEqual({ ok: true })
    expect(executeToolActionMock).toHaveBeenCalledWith(
      expect.objectContaining({
        actionKey: "subject.delete",
        input: { subjectId: SUBJECT_ID, expectedRevision: 3 },
      })
    )
    expect(revalidatePathMock.mock.calls.map((c: unknown[]) => c[0])).toEqual([
      "/workspace/demo-ws",
      "/workspace/demo-ws/exam-prep",
      `/workspace/demo-ws/exam-prep/${EXAM_ID}`,
    ])

    currentRole = "VIEWER"
    const viewerDenied = await deleteSubjectAction({
      workspaceSlug: "demo-ws",
      examId: EXAM_ID,
      subjectId: SUBJECT_ID,
    })
    expect(viewerDenied.ok).toBe(false)

    currentRole = "OWNER"
    const badWeightage = await updateSubjectAction({
      workspaceSlug: "demo-ws",
      examId: EXAM_ID,
      subjectId: SUBJECT_ID,
      title: "OS",
      weightage: 120,
    })
    expect(badWeightage.ok).toBe(false)
  })

  test("SubjectCard keeps BreadcrumbLink unclipped and mounts SubjectManagementActions outside it when canWrite is true", () => {
    const writableHtml = renderToStaticMarkup(
      <SubjectCard
        workspaceSlug="demo-ws"
        examId={EXAM_ID}
        subject={sampleOverview}
        canWrite
      />
    )
    expect(writableHtml).toContain("group/subject relative h-full")
    expect(writableHtml).toContain("data-subject-actions")
    expect(writableHtml).toContain("data-subject-mobile-actions")
    expect(writableHtml).toContain(
      "mr-9 md:mr-0 md:group-focus-within/subject:opacity-0 md:group-hover/subject:opacity-0 md:[@media(not_(any-pointer:fine))]:mr-28"
    )
    expect(writableHtml).toContain("top-2 right-2 z-20 md:hidden")
    expect(writableHtml).toContain(
      "[@media(not_(any-pointer:fine))]:pointer-events-auto [@media(not_(any-pointer:fine))]:opacity-100"
    )
    expect(writableHtml).not.toContain("any-hover:none")
    expect(writableHtml).not.toContain("[@media(hover:none)]")
    expect(writableHtml).toContain('aria-label="Edit Operating Systems"')
    expect(writableHtml).toContain(
      'aria-label="Remove Operating Systems from exam"'
    )
    expect(writableHtml).toContain('aria-label="Delete Operating Systems"')

    const anchorCloseIdx = writableHtml.indexOf("</a>")
    const desktopActionsIdx = writableHtml.indexOf("data-subject-actions")
    const mobileActionsIdx = writableHtml.indexOf("data-subject-mobile-actions")
    expect(anchorCloseIdx).toBeGreaterThan(-1)
    expect(mobileActionsIdx).toBeGreaterThan(anchorCloseIdx)
    expect(desktopActionsIdx).toBeGreaterThan(anchorCloseIdx)

    const anchorTag = writableHtml.slice(0, writableHtml.indexOf(">", writableHtml.indexOf("<a ")) + 1)
    expect(anchorTag).toContain("relative")
    expect(anchorTag).not.toContain("overflow-hidden")
    const cardTagStart = writableHtml.indexOf('data-slot="card"')
    const cardTag = writableHtml.slice(
      cardTagStart,
      writableHtml.indexOf(">", cardTagStart) + 1
    )
    expect(cardTag).toContain("overflow-hidden")

    const readonlyHtml = renderToStaticMarkup(
      <SubjectCard
        workspaceSlug="demo-ws"
        examId={EXAM_ID}
        subject={sampleOverview}
      />
    )
    expect(readonlyHtml).not.toContain("data-subject-actions")
    expect(readonlyHtml).not.toContain("data-subject-mobile-actions")
  })

  test("SubjectHeader renders SubjectManagementActions next to Targets & Rules only when writable", () => {
    const headerSubject = {
      ...sampleOverview,
      isRequired: true,
      expectedMarks: null,
      foundationLevel: "Moderate" as const,
      overallProgress: 0,
      learningProgress: 0,
      revisionProgress: 0,
      practiceProgress: 0,
      testProgress: 0,
      position: 0,
      userId: "",
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
      updatedAt: new Date("2026-01-01T00:00:00.000Z"),
      chapters: [],
      tests: [],
      mockTests: [],
    }
    const writableHtml = renderToStaticMarkup(
      <SubjectHeader
        workspaceSlug="demo-ws"
        examId={EXAM_ID}
        subject={headerSubject}
        canWrite
      />
    )
    expect(writableHtml).toContain("Targets &amp; Rules")
    expect(writableHtml).toContain("data-subject-header-actions")
    expect(writableHtml).toContain('aria-label="Actions for Operating Systems"')

    const readonlyHtml = renderToStaticMarkup(
      <SubjectHeader
        workspaceSlug="demo-ws"
        examId={EXAM_ID}
        subject={headerSubject}
      />
    )
    expect(readonlyHtml).toContain("Targets &amp; Rules")
    expect(readonlyHtml).not.toContain("data-subject-header-actions")
  })
})
