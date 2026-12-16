"use client"

import Link from "next/link"
import {
  AlertTriangleIcon,
  CalculatorIcon,
  CheckCircle2Icon,
  CopyIcon,
  GlobeIcon,
  LayersIcon,
  LinkIcon,
  LockKeyholeIcon,
  MonitorIcon,
  PlayIcon,
} from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { formatAttemptDate } from "@/lib/dates/attempt-date"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import type { CommunityPaperDetailView } from "@/lib/tools/definitions/mock-tests/repository"
import { formatNumber } from "@/lib/tools/mock-tests/kind-labels"
import {
  formatAuthorAttribution,
  resolveVisibilityPresentation,
  summarizePaperMetadata,
} from "@/lib/tools/mock-tests/share-page-model"
import { PAPER_TYPES } from "../assessment-paper-types"
import { RichContent } from "../editor/rich-content"
import { StartAttemptButton } from "../start-attempt-button"
import { AssessmentPanel } from "./assessment-panel"

/** Public discovery and pre-test overview; workspace permissions and attempts live elsewhere. */
export function TestProfileHeroCard({
  paper,
  userWorkspaceSlug,
  isAuthorOrInSameWorkspace,
  signedIn,
  cloning,
  onCloneAndStart,
}: {
  mode: "public"
  paper: CommunityPaperDetailView
  userWorkspaceSlug?: string
  isAuthorOrInSameWorkspace: boolean
  signedIn?: boolean
  cloning?: boolean
  onCloneAndStart?: () => void
}) {
  const type = PAPER_TYPES.find((item) => item.id === paper.taxonomy?.paperType)
  const visibility = resolveVisibilityPresentation(paper.visibility)
  const VisibilityIcon =
    visibility.kind === "unlisted"
      ? LinkIcon
      : visibility.kind === "public"
        ? GlobeIcon
        : LockKeyholeIcon
  const attribution = formatAuthorAttribution(
    paper.authorName,
    paper.workspaceName
  )
  const metadata = summarizePaperMetadata(
    paper.questionsPreview,
    paper.calculatorAllowed
  )
  const taxonomyLine = [
    paper.taxonomy?.examTag,
    paper.taxonomy?.subjects?.join(", "),
  ]
    .filter(Boolean)
    .join(" / ")

  const helperCopy =
    isAuthorOrInSameWorkspace && userWorkspaceSlug
      ? "This assessment lives in your workspace. Open it to take, review, or manage it."
      : userWorkspaceSlug
        ? paper.allowCloning
          ? "Take this assessment now or clone a copy into your workspace."
          : "Take this shared assessment from your active workspace."
        : signedIn
          ? "Activate Assessments in a workspace to take or clone this assessment."
          : "Sign in to take this assessment, clone it, or track your results."

  const mobileCbtNote = isAuthorOrInSameWorkspace
    ? "Timed CBT attempts require a screen 1024px or wider. Review details or copy the link anytime on mobile."
    : paper.allowCloning && userWorkspaceSlug
      ? "Timed CBT attempts require a screen 1024px or wider. Copy link and clone actions work on mobile."
      : "Timed CBT attempts require a screen 1024px or wider. Review rules or copy the link anytime on mobile."

  return (
    <AssessmentPanel aria-labelledby="public-assessment-title">
      <div className="flex min-w-0 flex-col gap-3 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {type ? <Badge variant="outline">{type.label}</Badge> : null}
            <Badge variant="secondary">
              <VisibilityIcon className="size-3" aria-hidden="true" />
              {visibility.label}
            </Badge>
          </div>
          {paper.publishedAt ? (
            <p className="text-xs text-muted-foreground tabular-nums">
              Published {formatAttemptDate(paper.publishedAt)}
            </p>
          ) : null}
        </div>

        <h1
          id="public-assessment-title"
          className="font-heading text-2xl leading-tight font-bold break-words sm:text-3xl"
        >
          {paper.title}
        </h1>

        {paper.summary?.trim() ? (
          <RichContent
            html={paper.summary}
            className="max-w-3xl text-sm leading-relaxed text-muted-foreground"
          />
        ) : null}

        {taxonomyLine ? (
          <p className="text-sm break-words text-muted-foreground">
            {taxonomyLine}
          </p>
        ) : null}

        <p className="text-xs text-muted-foreground">{attribution}</p>

        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          {metadata.breakdownText ? (
            <span
              className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-muted/40 px-2.5 py-1 text-xs font-medium text-foreground/90 tabular-nums"
              title={metadata.kindBreakdown
                .map((item) => `${item.count} ${item.fullLabel}`)
                .join(", ")}
            >
              <LayersIcon
                className="size-3 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              {metadata.breakdownText}
            </span>
          ) : null}

          {metadata.negativeMarkingLabel ? (
            <span
              className={
                metadata.hasNegativeMarking
                  ? "inline-flex items-center gap-1.5 rounded-full border border-brand-amber-line bg-brand-amber-soft px-2.5 py-1 text-xs font-medium text-brand-amber-ink"
                  : "inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-muted/40 px-2.5 py-1 text-xs font-medium text-muted-foreground"
              }
            >
              {metadata.hasNegativeMarking ? (
                <AlertTriangleIcon
                  className="size-3 shrink-0"
                  aria-hidden="true"
                />
              ) : (
                <CheckCircle2Icon
                  className="size-3 shrink-0 text-success-ink"
                  aria-hidden="true"
                />
              )}
              {metadata.negativeMarkingLabel}
            </span>
          ) : null}

          <span className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-muted/40 px-2.5 py-1 text-xs font-medium text-muted-foreground">
            <CalculatorIcon className="size-3 shrink-0" aria-hidden="true" />
            {metadata.calculatorLabel}
          </span>
        </div>
      </div>

      <dl className="grid grid-cols-2 border-t border-border bg-muted/20 sm:grid-cols-4 [&>div]:min-w-0 [&>div]:border-border [&>div]:p-4 sm:[&>div]:px-6 sm:[&>div+div]:border-l [&>div:nth-child(even)]:border-l [&>div:nth-child(n+3)]:border-t sm:[&>div:nth-child(n+3)]:border-t-0">
        <div>
          <dt className="text-xs text-muted-foreground">Questions</dt>
          <dd className="mt-1 text-lg font-semibold tabular-nums">
            {formatNumber(paper.questionCount)}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Duration</dt>
          <dd className="mt-1 text-lg font-semibold tabular-nums">
            {paper.durationMinutes
              ? `${formatNumber(paper.durationMinutes)} min`
              : "Untimed"}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Marks</dt>
          <dd className="mt-1 text-lg font-semibold tabular-nums">
            {paper.totalMarks === null ? "—" : formatNumber(paper.totalMarks)}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Cohort attempts</dt>
          <dd className="mt-1 text-lg font-semibold tabular-nums">
            {formatNumber(paper.attemptsCount)}
          </dd>
          {paper.avgScorePercentage !== null ? (
            <dd className="mt-1 text-xs text-muted-foreground tabular-nums">
              Average score: {formatNumber(paper.avgScorePercentage)}%
            </dd>
          ) : null}
        </div>
      </dl>

      <div className="flex flex-col gap-3 border-t border-border p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="min-w-0 space-y-1.5">
          <p className="text-xs leading-relaxed text-muted-foreground">
            {helperCopy}
          </p>
          <p className="flex items-start gap-1.5 text-xs text-muted-foreground lg:hidden">
            <MonitorIcon
              className="mt-0.5 size-3.5 shrink-0"
              aria-hidden="true"
            />
            <span>{mobileCbtNote}</span>
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {isAuthorOrInSameWorkspace && userWorkspaceSlug ? (
            <Link
              href={workspaceRoutes.mockTests.detail(
                userWorkspaceSlug,
                paper.id
              )}
              className={buttonVariants({ className: "h-11" })}
            >
              <PlayIcon data-icon="inline-start" aria-hidden="true" />
              Open in Workspace
            </Link>
          ) : userWorkspaceSlug ? (
            <>
              {paper.allowCloning ? (
                <Button
                  variant="outline"
                  className="h-11"
                  disabled={cloning}
                  onClick={onCloneAndStart}
                >
                  <CopyIcon data-icon="inline-start" aria-hidden="true" />
                  {cloning ? "Cloning…" : "Clone to My Workspace"}
                </Button>
              ) : null}
              <StartAttemptButton
                workspaceSlug={userWorkspaceSlug}
                assessmentId={paper.id}
                community
                label="Take Assessment"
                className="h-11"
              />
            </>
          ) : signedIn ? (
            <Link
              href="/tools"
              className={buttonVariants({
                variant: "outline",
                className: "h-11",
              })}
            >
              Explore Assessments Tools
            </Link>
          ) : (
            <Link
              href={`/login?next=${encodeURIComponent(workspaceRoutes.mockTests.share(paper.id))}`}
              className={buttonVariants({ className: "h-11" })}
            >
              Sign in to take assessment
            </Link>
          )}
        </div>
      </div>
    </AssessmentPanel>
  )
}
