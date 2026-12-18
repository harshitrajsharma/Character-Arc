"use client"

import { BreadcrumbLink } from "@/components/navigation/breadcrumb-link"
import { Book, Target } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Card } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { cn } from "@/lib/utils"
import { NavigationLinkFeedback } from "@/components/navigation/navigation-link-feedback"
import type { SubjectOverview } from "./progress-helper"
import {
  getFoundationLevelColor,
  getFoundationLevelBG,
  categoryVariants,
  progressVariants,
} from "./shared-styles"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import { SubjectManagementActions } from "./subject-management-actions"

export type SubjectCategory = "not-started" | "in-progress" | "completed"

interface SubjectCardProps {
  workspaceSlug: string
  subject: SubjectOverview
  examId: string
  canWrite?: boolean
  dragActivatorProps?: React.HTMLAttributes<HTMLAnchorElement>
  shouldSuppressNavigation?: () => boolean
  isDragging?: boolean
}

export function SubjectCard({
  workspaceSlug,
  subject,
  examId,
  canWrite = false,
  dragActivatorProps,
  shouldSuppressNavigation,
  isDragging = false,
}: SubjectCardProps) {
  const {
    overall,
    learning,
    revision,
    practice,
    test,
    category,
    foundationLevel,
  } = subject.progress

  return (
    <div className="group group/subject relative h-full transform-gpu hover:z-10">
      <BreadcrumbLink
        breadcrumb={{ label: subject.name }}
        href={workspaceRoutes.examPrep.subject(
          workspaceSlug,
          examId,
          subject.id
        )}
        {...dragActivatorProps}
        onClickCapture={(event) => {
          if (!shouldSuppressNavigation?.()) return

          event.preventDefault()
          event.stopPropagation()
        }}
        className={cn(
          "relative block h-full overflow-hidden rounded-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-hidden",
          dragActivatorProps && "cursor-pointer touch-manipulation select-none",
          isDragging && "cursor-grabbing"
        )}
        aria-label={`View subject details for ${subject.name}, overall progress ${overall} percent, status is ${category.replace("-", " ")}`}
      >
        <Card
          className={cn(
            "relative h-full border border-white/10 p-4 duration-300 motion-safe:transition-[scale,box-shadow,border-color,background-color]",
            categoryVariants[category].cardHover,
            "group-hover:border-white/30 group-hover:shadow-xl motion-safe:group-hover:scale-[1.02] dark:group-hover:border-white/20",
            "before:absolute before:inset-0 before:rounded-lg before:bg-linear-to-b before:from-white/5 before:to-black/5 before:dark:from-white/5 before:dark:to-black/20",
            "after:absolute after:inset-0 after:rounded-lg after:bg-background/5 after:opacity-0",
            "hover:after:opacity-100",
            isDragging &&
              "border-brand-neon-line shadow-xl motion-safe:scale-[1.01]"
          )}
        >
          <div className="relative z-10 space-y-4">
            {/* Header Section */}
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-4">
                <h2 className="wrap-break-words line-clamp-2 min-h-12 text-xl leading-tight font-bold text-foreground">
                  {subject.name}
                </h2>
                <div
                  className={cn(
                    "flex items-center gap-2 transition-opacity motion-reduce:transition-none",
                    canWrite &&
                      "mr-9 md:mr-0 md:[@media(any-hover:hover)]:group-focus-within/subject:opacity-0 md:[@media(any-hover:hover)]:group-hover/subject:opacity-0 md:[@media(any-hover:none)]:mr-28"
                  )}
                >
                  <Badge
                    className={cn(
                      "shrink-0 rounded-md px-2 py-1 text-xs font-medium backdrop-blur-sm",
                      categoryVariants[category].badge
                    )}
                  >
                    {overall}%
                  </Badge>
                </div>
              </div>

              <div className="flex items-center gap-3 text-sm text-muted-foreground">
                <div className="flex items-center gap-1.5">
                  <Book
                    className="h-4 w-4 text-muted-foreground/75"
                    aria-hidden="true"
                  />
                  <span>{subject.chapterCount} chapters</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Target
                    className="h-4 w-4 text-muted-foreground/75"
                    aria-hidden="true"
                  />
                  <span>{subject.topicCount} topics</span>
                </div>
              </div>
            </div>

            {/* Stats Grid */}
            <div className="grid grid-cols-2 gap-3">
              <div className="relative overflow-hidden rounded-lg border border-border/30 bg-muted/50">
                <div className="absolute top-0 bottom-0 left-0 w-1 bg-brand-violet" />
                <div className="p-2.5">
                  <p className="text-xs tracking-wider text-muted-foreground uppercase">
                    Weightage
                  </p>
                  <p className="mt-0.5 text-lg font-semibold text-brand-violet-ink">
                    {subject.weightage}%
                  </p>
                </div>
              </div>

              <div className="relative overflow-hidden rounded-lg border border-border/30 bg-muted/50">
                <div
                  className={cn(
                    "absolute top-0 bottom-0 left-0 w-1",
                    getFoundationLevelBG(foundationLevel)
                  )}
                />
                <div className="p-2.5">
                  <p className="text-xs tracking-wider text-muted-foreground uppercase">
                    Foundation
                  </p>
                  <p
                    className={cn(
                      "mt-0.5 text-lg font-semibold capitalize",
                      getFoundationLevelColor(foundationLevel)
                    )}
                  >
                    {foundationLevel}
                  </p>
                </div>
              </div>
            </div>

            {/* Progress Section */}
            <div className="space-y-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium text-muted-foreground">
                    Overall Progress
                  </span>
                  <span className="font-semibold">{overall}%</span>
                </div>
                <Progress
                  value={overall}
                  className="h-2 bg-secondary/50"
                  indicatorClassName="bg-foreground/80"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                {[
                  {
                    label: "Learning",
                    value: learning,
                    color: progressVariants.learning.high,
                  },
                  {
                    label: "Revision",
                    value: revision,
                    color: progressVariants.revision.high,
                  },
                  {
                    label: "Practice",
                    value: practice,
                    color: progressVariants.practice.high,
                  },
                  {
                    label: "Test",
                    value: test,
                    color: progressVariants.test.high,
                  },
                ].map((item) => (
                  <div key={item.label} className="space-y-1">
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span>{item.label}</span>
                      <span>{item.value}%</span>
                    </div>
                    <Progress
                      value={item.value}
                      className="h-1.5 bg-secondary/50"
                      indicatorClassName={item.color}
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </Card>
        <NavigationLinkFeedback />
      </BreadcrumbLink>
      {canWrite ? (
        <SubjectManagementActions
          workspaceSlug={workspaceSlug}
          examId={examId}
          subject={subject}
        />
      ) : null}
    </div>
  )
}
