import Link from "next/link"
import { ArrowRightIcon, PlusIcon } from "lucide-react"
import { NavigationLinkFeedback } from "@/components/navigation/navigation-link-feedback"
import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import { formatNumber } from "@/lib/tools/mock-tests/kind-labels"
import { cn } from "@/lib/utils"
import type { HomeReadyTestItem } from "@/lib/workspaces/workspace-home-cockpit"

function formatReadyTestMeta(test: HomeReadyTestItem): string {
  const parts = [`${test.questionCount} Qs`]
  if (test.durationMinutes && test.durationMinutes > 0) {
    parts.push(`${test.durationMinutes}m`)
  }
  if (test.totalMarks !== null && test.totalMarks > 0) {
    parts.push(`${formatNumber(test.totalMarks)} marks`)
  }
  return parts.join(" · ")
}

export function ReadyTestsCard({
  workspaceSlug,
  readyTests,
  canEdit,
}: {
  workspaceSlug: string
  readyTests: readonly HomeReadyTestItem[]
  canEdit: boolean
}) {
  const assessmentsHome = workspaceRoutes.mockTests.home(workspaceSlug)

  return (
    <section
      aria-labelledby="ready-tests-heading"
      className="flex flex-col divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card"
    >
      <div className="flex items-center justify-between gap-2 px-4 py-3.5 sm:px-5">
        <h2
          id="ready-tests-heading"
          className="font-heading text-base font-semibold text-foreground"
        >
          Ready to take
        </h2>

        <Link
          href={assessmentsHome}
          className="relative inline-flex min-h-8 shrink-0 items-center gap-1 overflow-hidden rounded-full px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none"
        >
          <span>Assessments</span>
          <ArrowRightIcon className="size-3.5" aria-hidden="true" />
          <NavigationLinkFeedback />
        </Link>
      </div>

      {readyTests.length > 0 ? (
        <ul className="divide-y divide-border">
          {readyTests.map((test) => (
            <li
              key={test.id}
              className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="line-clamp-2 text-sm font-medium text-foreground sm:line-clamp-1">
                    {test.title}
                  </p>
                  {test.isUntaken ? (
                    <Badge
                      variant="secondary"
                      className="shrink-0 rounded-full bg-brand-violet-soft px-2 py-0 text-[11px] font-medium text-brand-violet-ink"
                    >
                      New
                    </Badge>
                  ) : null}
                </div>
                <p className="mt-0.5 font-mono text-xs text-muted-foreground tabular-nums">
                  {formatReadyTestMeta(test)}
                </p>
              </div>

              <Link
                href={test.href}
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                  "relative min-h-10 shrink-0 gap-1 overflow-hidden rounded-full px-3 text-xs sm:min-h-8 motion-reduce:transition-none"
                )}
              >
                <span>{canEdit ? "Start" : "View"}</span>
                <ArrowRightIcon className="size-3.5" aria-hidden="true" />
                <NavigationLinkFeedback />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5">
          <p className="text-xs text-muted-foreground">
            No published tests ready right now.
          </p>
          {canEdit ? (
            <Link
              href={workspaceRoutes.mockTests.new(workspaceSlug)}
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "relative min-h-9 gap-1 overflow-hidden rounded-full text-xs sm:min-h-8 motion-reduce:transition-none"
              )}
            >
              <PlusIcon className="size-3.5" aria-hidden="true" />
              <span>Create assessment</span>
              <NavigationLinkFeedback />
            </Link>
          ) : (
            <Link
              href={assessmentsHome}
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "relative min-h-9 overflow-hidden rounded-full text-xs sm:min-h-8 motion-reduce:transition-none"
              )}
            >
              Open Assessments
              <NavigationLinkFeedback />
            </Link>
          )}
        </div>
      )}
    </section>
  )
}
