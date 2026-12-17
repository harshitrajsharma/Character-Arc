"use client"

import Link from "next/link"
import { ArrowRightIcon, PlusIcon } from "lucide-react"
import { NavigationLinkFeedback } from "@/components/navigation/navigation-link-feedback"
import { useOptionalSettings } from "@/components/settings/settings-context"
import { buttonVariants } from "@/components/ui/button"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import { type ExamCountdownTone } from "@/lib/tools/exam-prep/overview"
import { cn } from "@/lib/utils"

export type SwitcherExamTab = {
  id: string
  title: string
  countdownLabel: string | null
  countdownTone: ExamCountdownTone | null
}

export function OpenAiConnectionsTrigger({
  workspaceSlug,
  activeConnections,
  variant = "pill",
  className,
}: {
  workspaceSlug: string
  activeConnections: number
  variant?: "pill" | "link"
  className?: string
}) {
  const settings = useOptionalSettings()
  const isConnected = activeConnections > 0
  const connectionText = isConnected
    ? activeConnections > 1
      ? `AI connected · ${activeConnections}`
      : "AI connected"
    : "Connect AI"

  const handleOpen = (event: React.MouseEvent<HTMLButtonElement>) => {
    settings?.openSettings("mcp", workspaceSlug, event.currentTarget)
  }

  if (variant === "link") {
    return (
      <button
        type="button"
        onClick={handleOpen}
        className={cn(
          "inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none",
          className
        )}
      >
        <span>AI connections</span>
        <ArrowRightIcon className="size-3.5" aria-hidden="true" />
      </button>
    )
  }

  return (
    <button
      type="button"
      onClick={handleOpen}
      data-testid="mcp-status-pill"
      aria-label={
        isConnected
          ? `${activeConnections} AI ${activeConnections === 1 ? "assistant" : "assistants"} connected. Manage AI connections`
          : "Connect AI assistant"
      }
      className={cn(
        "inline-flex min-h-9 items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none",
        isConnected
          ? "border-success-line bg-success-soft text-success-ink hover:opacity-90"
          : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
        className
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "size-2 shrink-0 rounded-full",
          isConnected ? "bg-success" : "bg-muted-foreground/50"
        )}
      />
      <span className="truncate">{connectionText}</span>
    </button>
  )
}

export function WorkspaceCockpitHeader({
  workspaceName,
  workspaceSlug,
  exams,
  selectedExamId,
  activeConnections,
  hasExamPrep,
  canEdit,
}: {
  workspaceName: string
  workspaceSlug: string
  exams: readonly SwitcherExamTab[]
  selectedExamId: string | null
  activeConnections: number
  hasExamPrep: boolean
  canEdit: boolean
}) {
  const homePath = workspaceRoutes.home(workspaceSlug)
  const showExamSwitcher = hasExamPrep && exams.length > 1

  return (
    <header className="flex flex-col gap-4 border-b border-border pb-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted-foreground">Workspace</p>
          <h1 className="mt-0.5 truncate font-heading text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            {workspaceName}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <OpenAiConnectionsTrigger
            workspaceSlug={workspaceSlug}
            activeConnections={activeConnections}
            variant="pill"
          />
          {hasExamPrep ? (
            <Link
              href={workspaceRoutes.examPrep.home(workspaceSlug)}
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "min-h-9 gap-1.5 rounded-full motion-reduce:transition-none"
              )}
            >
              <span>All exams</span>
              <ArrowRightIcon className="size-3.5" aria-hidden="true" />
              <NavigationLinkFeedback />
            </Link>
          ) : null}
          {hasExamPrep && canEdit && exams.length === 0 ? (
            <Link
              href={workspaceRoutes.examPrep.new(workspaceSlug)}
              className={cn(
                buttonVariants({ size: "sm" }),
                "min-h-9 gap-1.5 rounded-full motion-reduce:transition-none"
              )}
            >
              <PlusIcon className="size-3.5" aria-hidden="true" />
              <span>New exam</span>
              <NavigationLinkFeedback />
            </Link>
          ) : null}
        </div>
      </div>

      {showExamSwitcher ? (
        <nav
          aria-label="Exam switcher"
          className="-mx-1 flex items-center overflow-x-auto px-1 pb-0.5"
        >
          <div className="inline-flex min-w-0 items-center gap-1 rounded-full border border-border bg-muted/40 p-1">
            {exams.map((exam) => {
              const isActive = exam.id === selectedExamId
              return (
                <Link
                  key={exam.id}
                  href={`${homePath}?exam=${encodeURIComponent(exam.id)}`}
                  scroll={false}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none sm:gap-2 sm:px-3.5 sm:text-sm",
                    isActive
                      ? "border border-border bg-card text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <span className="max-w-40 truncate sm:max-w-48">
                    {exam.title}
                  </span>
                  {exam.countdownLabel ? (
                    <span
                      className={cn(
                        "font-mono text-xs tabular-nums",
                        exam.countdownTone === "soon" ||
                          exam.countdownTone === "today"
                          ? "font-semibold text-brand-amber-ink"
                          : "text-muted-foreground"
                      )}
                    >
                      {exam.countdownLabel}
                    </span>
                  ) : null}
                  <NavigationLinkFeedback />
                </Link>
              )
            })}
          </div>
        </nav>
      ) : null}
    </header>
  )
}
