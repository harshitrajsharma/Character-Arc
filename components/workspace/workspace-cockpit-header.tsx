"use client"

import Link from "next/link"
import { ArrowRightIcon, PlusIcon } from "lucide-react"
import { NavigationLinkFeedback } from "@/components/navigation/navigation-link-feedback"
import { useOptionalSettings } from "@/components/settings/settings-context"
import { buttonVariants } from "@/components/ui/button"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import { cn } from "@/lib/utils"
import type { CandidateGreeting } from "@/lib/workspaces/workspace-greeting"

export function OpenAiConnectionsTrigger({
  workspaceSlug,
  activeConnections,
  className,
}: {
  workspaceSlug: string
  activeConnections: number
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
        "inline-flex min-h-9 shrink-0 items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none",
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
  greeting,
  examCount,
  activeConnections,
  hasExamPrep,
  canEdit,
}: {
  workspaceName: string
  workspaceSlug: string
  greeting?: CandidateGreeting
  examCount: number
  activeConnections: number
  hasExamPrep: boolean
  canEdit: boolean
}) {
  const heading = greeting?.heading ?? workspaceName
  const subtitle = greeting?.subtitle ?? null

  return (
    <header className="flex flex-wrap items-start justify-between gap-3 sm:items-center">
      <div className="min-w-0">
        <h1 className="font-heading text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
          {heading}
        </h1>
        {subtitle ? (
          <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <OpenAiConnectionsTrigger
          workspaceSlug={workspaceSlug}
          activeConnections={activeConnections}
        />

        {hasExamPrep ? (
          <Link
            href={workspaceRoutes.examPrep.home(workspaceSlug)}
            className={cn(
              buttonVariants({ variant: "outline", size: "sm" }),
              "relative min-h-9 shrink-0 gap-1.5 overflow-hidden rounded-full motion-reduce:transition-none"
            )}
          >
            <span>All exams</span>
            <ArrowRightIcon className="size-3.5" aria-hidden="true" />
            <NavigationLinkFeedback />
          </Link>
        ) : null}

        {hasExamPrep && canEdit && examCount === 0 ? (
          <Link
            href={workspaceRoutes.examPrep.new(workspaceSlug)}
            className={cn(
              buttonVariants({ size: "sm" }),
              "relative min-h-9 shrink-0 gap-1.5 overflow-hidden rounded-full motion-reduce:transition-none"
            )}
          >
            <PlusIcon className="size-3.5" aria-hidden="true" />
            <span>New exam</span>
            <NavigationLinkFeedback />
          </Link>
        ) : null}
      </div>
    </header>
  )
}
