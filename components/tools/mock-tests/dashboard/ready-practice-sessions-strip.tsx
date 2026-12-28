import Link from "next/link"
import { ArrowRightIcon, PlayCircleIcon, SparklesIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import type { PracticeSessionSummary } from "@/lib/tools/mock-tests/practice-service"

export function ReadyPracticeSessionsStrip({
  workspaceSlug,
  sessions,
}: {
  workspaceSlug: string
  sessions: PracticeSessionSummary[]
}) {
  if (sessions.length === 0) return null

  return (
    <section
      aria-labelledby="dashboard-ready-practice-heading"
      className="overflow-hidden rounded-xl border border-border bg-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3 sm:px-5">
        <div className="flex items-center gap-2">
          <h2
            id="dashboard-ready-practice-heading"
            className="text-sm font-semibold text-foreground"
          >
            Ready to practice
          </h2>
          <Badge variant="secondary" className="tabular-nums">
            {sessions.length}
          </Badge>
        </div>
        <Link
          href={workspaceRoutes.mockTests.practice(workspaceSlug)}
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          Open Practice Room
          <ArrowRightIcon className="size-3.5" aria-hidden="true" />
        </Link>
      </div>

      <ul className="divide-y divide-border">
        {sessions.slice(0, 3).map((session) => {
          const isResuming = session.completedCount > 0
          return (
            <li
              key={session.id}
              className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-5"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate text-sm font-medium text-foreground">
                    {session.title}
                  </p>
                  {session.source === "agent" ? (
                    <Badge
                      variant="outline"
                      className="border-brand-cyan-line bg-brand-cyan-soft text-brand-cyan-ink"
                    >
                      <SparklesIcon
                        data-icon="inline-start"
                        aria-hidden="true"
                      />
                      Agent
                    </Badge>
                  ) : null}
                </div>
                {session.note ? (
                  <p className="truncate text-xs text-muted-foreground">
                    {session.note}
                  </p>
                ) : null}
              </div>

              <div className="flex items-center justify-between gap-3 sm:shrink-0 sm:justify-end">
                <span className="text-xs text-muted-foreground tabular-nums">
                  {session.completedCount} / {session.totalCount} solved
                </span>
                <Link
                  href={workspaceRoutes.mockTests.practiceSession(
                    workspaceSlug,
                    session.id
                  )}
                  className={buttonVariants({
                    size: "sm",
                    variant: isResuming ? "outline" : "default",
                    className: "h-9 shrink-0",
                  })}
                >
                  <PlayCircleIcon data-icon="inline-start" aria-hidden="true" />
                  {isResuming ? "Resume" : "Start"}
                </Link>
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
