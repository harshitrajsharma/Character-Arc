// @ts-expect-error Bun supplies this module at test runtime.
import { describe, expect, mock, test } from "bun:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { readFileSync } from "node:fs"
import path from "node:path"

mock.module("server-only", () => ({}))

mock.module("@/components/ui/dialog", () => ({
  Dialog: ({
    open,
    children,
  }: {
    open?: boolean
    children?: React.ReactNode
  }) => (open ? <div data-dialog-root="">{children}</div> : null),
  DialogContent: ({
    children,
    showCloseButton = true,
    className,
    ...props
  }: {
    children?: React.ReactNode
    showCloseButton?: boolean
    className?: string
  } & Record<string, unknown>) => (
    <div
      role="dialog"
      data-show-close={String(showCloseButton)}
      className={className}
      {...props}
    >
      {showCloseButton ? <button type="button" aria-label="Close" /> : null}
      {children}
    </div>
  ),
  DialogHeader: ({
    children,
    className,
  }: {
    children?: React.ReactNode
    className?: string
  }) => <div className={className}>{children}</div>,
  DialogTitle: ({
    children,
    className,
  }: {
    children?: React.ReactNode
    className?: string
  }) => <h2 className={className}>{children}</h2>,
  DialogDescription: ({
    children,
    className,
  }: {
    children?: React.ReactNode
    className?: string
  }) => <p className={className}>{children}</p>,
  DialogFooter: ({
    children,
    className,
  }: {
    children?: React.ReactNode
    className?: string
  }) => <div className={className}>{children}</div>,
}))

const { DiscardDraftDialog, executeDiscardDraftReload } = await import(
  "@/components/tools/mock-tests/discard-draft-dialog"
)
const { default: AttemptAnalysisLoading } = await import(
  "@/app/(app)/workspace/[workspaceSlug]/assessments/attempts/[attemptId]/analysis/loading"
)
const { default: AttemptExamRoomLoading } = await import(
  "@/app/(app)/workspace/[workspaceSlug]/assessments/attempts/[attemptId]/loading"
)
const { default: EditAssessmentLoading } = await import(
  "@/app/(app)/workspace/[workspaceSlug]/assessments/[assessmentId]/edit/loading"
)
const { default: QuestionBankLoading } = await import(
  "@/app/(app)/workspace/[workspaceSlug]/assessments/questions/loading"
)
const { default: EditQuestionLoading } = await import(
  "@/app/(app)/workspace/[workspaceSlug]/assessments/questions/[questionId]/edit/loading"
)
const { default: AuthoringSuiteLoading } = await import(
  "@/app/(app)/workspace/[workspaceSlug]/assessments/authoring/loading"
)

type ReactNodeWithProps = React.ReactElement<{
  children?: React.ReactNode
  onClick?: () => void
  disabled?: boolean
}>

function textOf(node: React.ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node)
  if (Array.isArray(node)) return node.map(textOf).join(" ")
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return textOf(node.props.children)
  }
  return ""
}

function collectClickableElements(node: React.ReactNode): ReactNodeWithProps[] {
  const result: ReactNodeWithProps[] = []
  function visit(current: React.ReactNode) {
    if (!current || typeof current !== "object") return
    if (Array.isArray(current)) {
      current.forEach(visit)
      return
    }
    if (!React.isValidElement(current)) return
    const el = current as ReactNodeWithProps
    if (typeof el.props.onClick === "function") {
      result.push(el)
    }
    if (typeof el.type === "function") {
      const rendered = (el.type as (props: unknown) => React.ReactNode)(el.props)
      visit(rendered)
      return
    }
    if (el.props.children) {
      visit(el.props.children)
    }
  }
  visit(node)
  return result
}

describe("DiscardDraftDialog and AttemptPlayer confirmation replacement", () => {
  test("renders open, pending, and closed states with accessible loading controls", () => {
    expect(
      renderToStaticMarkup(
        <DiscardDraftDialog
          open={false}
          pending={false}
          onOpenChange={() => {}}
          onConfirm={() => {}}
        />
      )
    ).toBe("")

    const openHtml = renderToStaticMarkup(
      <DiscardDraftDialog
        open
        pending={false}
        onOpenChange={() => {}}
        onConfirm={() => {}}
      />
    )
    expect(openHtml).toContain('role="dialog"')
    expect(openHtml).toContain("Use server answers?")
    expect(openHtml).toContain(
      "Discard the unsynced answers from this tab and load the answers saved on the server?"
    )
    expect(openHtml).toContain("Keep local draft")
    expect(openHtml).toContain("Use server answers")

    const pendingHtml = renderToStaticMarkup(
      <DiscardDraftDialog
        open
        pending
        onOpenChange={() => {}}
        onConfirm={() => {}}
      />
    )
    expect(pendingHtml).toContain('aria-busy="true"')
    expect(pendingHtml).toContain('data-show-close="false"')
    expect(pendingHtml).toContain("Loading server answers...")
  })

  test("cancelling does not clear draft and confirming triggers queue.clearDraft cleanly", async () => {
    const clearDraft = mock(async () => true)
    const onReload = mock(() => {})
    const onOpenChange = mock((_open: boolean) => {})
    const onConfirm = mock(() => {
      void executeDiscardDraftReload({
        source: "submission",
        isDeadlineReached: () => false,
        clearDraft,
        onReload,
        onStatusFailed: () => {},
        onSubmissionIssue: () => {},
      })
    })

    const clickables = collectClickableElements(
      <DiscardDraftDialog
        open
        pending={false}
        onOpenChange={onOpenChange}
        onConfirm={onConfirm}
      />
    )
    const cancelBtn = clickables.find((btn) =>
      textOf(btn.props.children).includes("Keep local draft")
    )!
    const confirmBtn = clickables.find((btn) =>
      textOf(btn.props.children).includes("Use server answers")
    )!

    cancelBtn.props.onClick?.()
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(onConfirm).not.toHaveBeenCalled()
    expect(clearDraft).not.toHaveBeenCalled()

    confirmBtn.props.onClick?.()
    await Promise.resolve()
    expect(onConfirm).toHaveBeenCalledTimes(1)
    expect(clearDraft).toHaveBeenCalledTimes(1)
    expect(onReload).toHaveBeenCalledTimes(1)
  })

  test("preserves hasReachedDeadline guard and both failure handlers", async () => {
    const clearDraft = mock(async () => false)
    const onStatusFailed = mock(() => {})
    const onSubmissionIssue = mock((_msg: string) => {})

    const aborted = await executeDiscardDraftReload({
      source: "status",
      isDeadlineReached: () => true,
      clearDraft,
      onReload: () => {},
      onStatusFailed,
      onSubmissionIssue,
    })
    expect(aborted).toBe("aborted")
    expect(clearDraft).not.toHaveBeenCalled()

    const statusFail = await executeDiscardDraftReload({
      source: "status",
      isDeadlineReached: () => false,
      clearDraft,
      onReload: () => {},
      onStatusFailed,
      onSubmissionIssue,
    })
    expect(statusFail).toBe("failed")
    expect(onStatusFailed).toHaveBeenCalledTimes(1)

    const submissionFail = await executeDiscardDraftReload({
      source: "submission",
      isDeadlineReached: () => false,
      clearDraft,
      onReload: () => {},
      onStatusFailed,
      onSubmissionIssue,
    })
    expect(submissionFail).toBe("failed")
    expect(onSubmissionIssue).toHaveBeenCalledTimes(1)
  })

  test("AttemptPlayer removes all window.confirm and window.alert calls", () => {
    const playerSource = readFileSync(
      path.join(
        process.cwd(),
        "components/tools/mock-tests/attempt-player.tsx"
      ),
      "utf8"
    )
    expect(playerSource).not.toContain("window.confirm")
    expect(playerSource).not.toContain("window.alert")
    expect(playerSource).toContain("<DiscardDraftDialog")
  })
})

describe("Assessment loading skeletons and deduplicated router.refresh", () => {
  test("all 6 Assessment loading skeletons render accessible status landmarks without errors", () => {
    const skeletons = [
      { Component: AttemptAnalysisLoading, label: "Loading attempt analysis" },
      { Component: AttemptExamRoomLoading, label: "Loading assessment attempt" },
      { Component: EditAssessmentLoading, label: "Loading assessment builder" },
      { Component: QuestionBankLoading, label: "Loading question bank" },
      { Component: EditQuestionLoading, label: "Loading question editor" },
      { Component: AuthoringSuiteLoading, label: "Loading authoring suite" },
    ]
    for (const { Component, label } of skeletons) {
      const html = renderToStaticMarkup(<Component />)
      expect(html).toContain('aria-busy="true"')
      expect(html).toContain(label)
    }
  })

  test("revalidated mutation components omit redundant router.refresh() while keeping manual retry", () => {
    const filesWithoutRefresh = [
      "components/tools/exam-prep/exam-settings-form.tsx",
      "components/tools/exam-prep/subjects/settings/subject-settings-form.tsx",
      "components/tools/exam-prep/edit-exam-dialog.tsx",
      "components/tools/exam-prep/update-exam-date-dialog.tsx",
      "components/tools/exam-prep/create-exam-dialog.tsx",
      "components/tools/exam-prep/exam-list-actions.tsx",
      "components/tools/exam-prep/subjects/dialogs/add-chapter-dialog.tsx",
      "components/tools/mock-tests/publish-assessment-button.tsx",
      "components/tools/mock-tests/dashboard/assessment-management-actions.tsx",
    ]
    for (const relative of filesWithoutRefresh) {
      const src = readFileSync(path.join(process.cwd(), relative), "utf8")
      expect(src).not.toContain("router.refresh()")
    }

    const detailSrc = readFileSync(
      path.join(
        process.cwd(),
        "components/tools/mock-tests/mock-test-detail-view.tsx"
      ),
      "utf8"
    )
    // Manual retry keeps router.refresh(), while handleToggleAgentAccess omits it.
    expect(detailSrc.match(/router\.refresh\(\)/g)).toHaveLength(1)
    expect(detailSrc).toContain("startRetry(() => router.refresh())")
  })
})
