import Link from "next/link"
import { ArrowRightIcon, SparklesIcon } from "lucide-react"
import { NavigationLinkFeedback } from "@/components/navigation/navigation-link-feedback"
import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import { formatNumber } from "@/lib/tools/mock-tests/kind-labels"
import type { PracticeSessionSummary } from "@/lib/tools/mock-tests/practice-service"
import { cn } from "@/lib/utils"
import type { HomeReadyTestItem } from "@/lib/workspaces/workspace-home-cockpit"

type UpNextItem =
  | { kind: "practice"; key: string; session: PracticeSessionSummary }
  | { kind: "mock"; key: string; test: HomeReadyTestItem }

function formatMockMeta(test: HomeReadyTestItem): string {
  const parts = [`${test.questionCount} Qs`]
  if (test.durationMinutes && test.durationMinutes > 0) {
    parts.push(`${test.durationMinutes}m`)
  }
  if (test.totalMarks !== null && test.totalMarks > 0) {
    parts.push(`${formatNumber(test.totalMarks)} marks`)
  }
  return parts.join(" · ")
}

export function UpNextStrip({
  workspaceSlug,
  activePracticeSessions,
  readyTests,
  canEdit,
}: {
  workspaceSlug: string
  activePracticeSessions: readonly PracticeSessionSummary[]
  readyTests: readonly HomeReadyTestItem[]
  canEdit: boolean
}) {
  const practiceItems: UpNextItem[] = activePracticeSessions
    .slice(0, 3)
    .map((session) => ({
      kind: "practice",
      key: `practice-${session.id}`,
      session,
    }))

  const newMockItems: UpNextItem[] = readyTests
    .filter((test) => test.isUntaken)
    .slice(0, 3)
    .map((test) => ({
      kind: "mock",
      key: `mock-${test.id}`,
      test,
    }))

  const items = [...practiceItems, ...newMockItems].slice(0, 4)
  if (items.length === 0) return null

  const isSingle = items.length === 1
  const practiceHref = workspaceRoutes.mockTests.practice(workspaceSlug)
  const assessmentsHref = workspaceRoutes.mockTests.home(workspaceSlug)

  return (
    <section aria-labelledby="up-next-heading" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2
            id="up-next-heading"
            className="font-heading text-sm font-semibold text-foreground"
          >
            Up next
          </h2>
          <Badge variant="secondary" className="rounded-full tabular-nums">
            {items.length}
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <Link
            href={practiceHref}
            className="relative inline-flex min-h-8 shrink-0 items-center gap-1 overflow-hidden rounded-full px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none"
          >
            <span>Practice Room</span>
            <NavigationLinkFeedback />
          </Link>
          <span className="text-border" aria-hidden="true">
            ·
          </span>
          <Link
            href={assessmentsHref}
            className="relative inline-flex min-h-8 shrink-0 items-center gap-1 overflow-hidden rounded-full px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none"
          >
            <span>Assessments</span>
            <ArrowRightIcon className="size-3.5" aria-hidden="true" />
            <NavigationLinkFeedback />
          </Link>
        </div>
      </div>

      <ul
        className={cn(
          isSingle
            ? "flex flex-col gap-3"
            : "grid grid-cols-1 gap-3 md:grid-cols-2"
        )}
      >
        {items.map((item) => {
          if (item.kind === "practice") {
            const { session } = item
            const pct =
              session.totalCount > 0
                ? Math.min(
                    100,
                    Math.round(
                      (session.completedCount / session.totalCount) * 100
                    )
                  )
                : 0
            const sessionHref = workspaceRoutes.mockTests.practiceSession(
              workspaceSlug,
              session.id
            )
            return (
              <li
                key={item.key}
                className={cn(
                  "min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-5",
                  isSingle
                    ? "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
                    : "flex flex-col justify-between gap-3"
                )}
              >
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge
                      variant="outline"
                      className="rounded-full text-[11px] font-medium text-muted-foreground"
                    >
                      Practice Room
                    </Badge>
                    {session.source === "agent" ? (
                      <Badge
                        variant="outline"
                        className="rounded-full border-brand-cyan-line bg-brand-cyan-soft text-[11px] font-medium text-brand-cyan-ink"
                      >
                        <SparklesIcon className="size-3" aria-hidden="true" />
                        Agent
                      </Badge>
                    ) : null}
                  </div>
                  <div className="space-y-1">
                    <p className="line-clamp-2 text-sm font-medium text-foreground">
                      {session.title}
                    </p>
                    {session.note ? (
                      <p className="line-clamp-1 text-xs text-muted-foreground">
                        {session.note}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div
                  className={cn(
                    "flex flex-col gap-2.5",
                    isSingle
                      ? "sm:w-56 sm:shrink-0 sm:items-end"
                      : "sm:flex-row sm:items-end sm:justify-between"
                  )}
                >
                  <div
                    className={cn(
                      "min-w-0 space-y-1.5",
                      isSingle ? "w-full" : "flex-1"
                    )}
                  >
                    <p className="font-mono text-xs text-muted-foreground tabular-nums">
                      {session.completedCount} / {session.totalCount} solved
                    </p>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-brand-violet transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                  <Link
                    href={sessionHref}
                    className={cn(
                      buttonVariants({ size: "sm" }),
                      "relative min-h-10 shrink-0 gap-1 overflow-hidden rounded-full px-3.5 text-xs sm:min-h-8 motion-reduce:transition-none"
                    )}
                  >
                    <span>
                      {session.completedCount > 0 ? "Resume" : "Start"}
                    </span>
                    <ArrowRightIcon className="size-3.5" aria-hidden="true" />
                    <NavigationLinkFeedback />
                  </Link>
                </div>
              </li>
            )
          }

          const { test } = item
          const detailHref = workspaceRoutes.mockTests.detail(
            workspaceSlug,
            test.id
          )
          return (
            <li
              key={item.key}
              className={cn(
                "min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-5",
                isSingle
                  ? "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
                  : "flex flex-col justify-between gap-3"
              )}
            >
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge
                    variant="outline"
                    className="rounded-full border-brand-violet-line bg-brand-violet-soft text-[11px] font-medium text-brand-violet-ink"
                  >
                    New Mock
                  </Badge>
                </div>
                <div className="space-y-1">
                  <Link
                    href={detailHref}
                    className="relative inline-block max-w-full overflow-hidden text-sm font-medium text-foreground transition-colors hover:text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none"
                  >
                    <span className="line-clamp-2">{test.title}</span>
                    <NavigationLinkFeedback />
                  </Link>
                  <p className="font-mono text-xs text-muted-foreground tabular-nums">
                    {formatMockMeta(test)}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center sm:justify-end">
                <Link
                  href={test.href}
                  className={cn(
                    buttonVariants({
                      variant: canEdit ? "default" : "outline",
                      size: "sm",
                    }),
                    "relative min-h-10 w-full shrink-0 gap-1 overflow-hidden rounded-full px-3.5 text-xs sm:min-h-8 sm:w-auto motion-reduce:transition-none"
                  )}
                >
                  <span>{canEdit ? "Start" : "View"}</span>
                  <ArrowRightIcon className="size-3.5" aria-hidden="true" />
                  <NavigationLinkFeedback />
                </Link>
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
