// @ts-expect-error Bun supplies this module at test runtime.
import { beforeEach, describe, expect, mock, test } from "bun:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { readFileSync } from "node:fs"
import path from "node:path"

const WORKSPACE_ID = "11111111-1111-4111-8111-111111111111"
const INSTALLATION_ID = "22222222-2222-4222-8222-222222222222"
const EXAM_ID = "33333333-3333-4333-8333-333333333333"
const SUBJECT_1 = "44444444-4444-4444-8444-444444444441"
const SUBJECT_2 = "44444444-4444-4444-8444-444444444442"

const revalidatePathMock = mock((_path: string) => {})
const executeToolActionMock = mock(async (_args: Record<string, unknown>) => ({}))

mock.module("server-only", () => ({}))
mock.module("next/cache", () => ({
  revalidatePath: revalidatePathMock,
}))
mock.module("@/lib/tools/definitions/exam-prep/action-context", () => ({
  ExamPrepActionContextError: class extends Error {},
  getExamPrepActionContext: async () => ({
    userId: "user-1",
    workspaceId: WORKSPACE_ID,
    workspaceSlug: "demo-ws",
    installationId: INSTALLATION_ID,
    role: "OWNER",
  }),
}))
mock.module("@/lib/tools/execute-tool-action", () => ({
  executeToolAction: executeToolActionMock,
}))
mock.module("@/lib/prisma", () => ({
  prisma: {},
}))

const { reorderSubjectsAction } = await import(
  "@/lib/tools/exam-prep/actions/subject-actions"
)
const { ExamSubjectsGridSkeleton } = await import(
  "@/components/tools/exam-prep/subjects/exam-subjects-grid-skeleton"
)
const { default: ExamDetailLoading } = await import(
  "@/app/(app)/workspace/[workspaceSlug]/exam-prep/[id]/loading"
)

beforeEach(() => {
  revalidatePathMock.mockClear()
  executeToolActionMock.mockClear()
})

describe("Exam detail reorder & skeleton optimizations", () => {
  test("reorderSubjectsAction updates subject order via MCP action without calling revalidatePath", async () => {
    await reorderSubjectsAction({
      workspaceSlug: "demo-ws",
      examId: EXAM_ID,
      subjectIds: [SUBJECT_2, SUBJECT_1],
    })

    expect(executeToolActionMock).toHaveBeenCalledTimes(1)
    expect(executeToolActionMock.mock.calls[0]?.[0]).toMatchObject({
      workspaceId: WORKSPACE_ID,
      installationId: INSTALLATION_ID,
      toolKey: "core.exam-prep",
      actionKey: "exam.reorder-subjects",
      input: {
        examId: EXAM_ID,
        subjectIds: [SUBJECT_2, SUBJECT_1],
      },
    })
    expect(revalidatePathMock).not.toHaveBeenCalled()
  })

  test("SubjectsView maintains optimistic order with local state and rollback instead of useOptimistic snap-back", () => {
    const source = readFileSync(
      path.join(
        process.cwd(),
        "components/tools/exam-prep/subjects/subjects-view.tsx"
      ),
      "utf8"
    )
    expect(source).not.toContain("useOptimistic")
    expect(source).toContain("useState(subjects)")
    expect(source).toContain("setOrderedSubjects(previousSubjects)")
  })

  test("ExamSubjectsGridSkeleton renders accessible 3-column card grid matching design system tokens", () => {
    const html = renderToStaticMarkup(
      React.createElement(ExamSubjectsGridSkeleton)
    )

    expect(html).toContain('aria-label="Loading exam subjects"')
    expect(html).toContain('aria-busy="true"')
    expect(html).toContain('role="status"')
    expect(html).toContain("Loading exam subjects")
    expect(html).toContain("mx-auto w-full max-w-6xl px-4 md:px-6 xl:px-10")
    expect(html).toContain("grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3")
    expect(html).toContain("motion-reduce:animate-none")
  })

  test("ExamDetailLoading and Exam Detail Suspense fallback both compose recommendations + subject-grid skeletons", () => {
    const loadingHtml = renderToStaticMarkup(
      React.createElement(ExamDetailLoading)
    )
    expect(loadingHtml).toContain("Loading recommended next")
    expect(loadingHtml).toContain("Loading exam subjects")

    const pageSource = readFileSync(
      path.join(
        process.cwd(),
        "app/(app)/workspace/[workspaceSlug]/exam-prep/[id]/page.tsx"
      ),
      "utf8"
    )
    expect(pageSource).toContain("<ExamSubjectRecommendationsSkeleton />")
    expect(pageSource).toContain("<ExamSubjectsGridSkeleton />")
  })
})
