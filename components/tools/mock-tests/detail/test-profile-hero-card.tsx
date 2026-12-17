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
import { hasRichContent } from "../editor/html-utils"
import { RichContent } from "../editor/rich-content"
import { StartAttemptButton } from "../start-attempt-button"
import { AssessmentPanel } from "./assessment-panel"

/** Public discovery and pre-test overview; workspace permissions and attempts live elsewhere. */
export function TestProfileHeroCard({
  paper,
  takeWorkspaceSlug,
  cloneWorkspaceSlug,
  cloneWorkspaceIsPersonal = false,
  navigationWorkspaceSlug,
  isAuthorOrInSameWorkspace,
  signedIn,
  cloning,
  onCloneAndStart,
}: {
  mode: "public"
  paper: CommunityPaperDetailView
  takeWorkspaceSlug?: string
  cloneWorkspaceSlug?: string
  cloneWorkspaceIsPersonal?: boolean
  navigationWorkspaceSlug?: string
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

  const openInWorkspaceSlug = isAuthorOrInSameWorkspace
    ? navigationWorkspaceSlug
    : undefined
  const canTakeDirectly = !isAuthorOrInSameWorkspace && Boolean(takeWorkspaceSlug)
  const canClone =
    !isAuthorOrInSameWorkspace &&
    paper.allowCloning &&
    Boolean(cloneWorkspaceSlug)
  const cloneLabel = cloneWorkspaceIsPersonal
    ? "Clone to My Workspace"
    : "Clone to Workspace"

  const helperCopy = openInWorkspaceSlug
    ? "This assessment lives in your workspace. Open it to take, review, or manage it."
    : signedIn
      ? canTakeDirectly
        ? canClone
          ? "Take this assessment now or clone a copy into your workspace."
          : "Take this shared assessment from your personal workspace."
        : canClone
          ? "Enable Assessments in your personal workspace to take shared tests directly, or clone a copy into your workspace."
          : "Enable Assessments in your personal workspace to take shared tests directly."
      : "Sign in to take this assessment, clone it, or track your results."

  const mobileCbtNote = openInWorkspaceSlug
    ? "Timed CBT attempts require a screen 1024px or wider. Review details or copy the link anytime on mobile."
    : canClone && signedIn
      ? "Timed CBT attempts require a screen 1024px or wider. Copy link and clone actions work on mobile."
      : "Timed CBT attempts require a screen 1024px or wider. Review rules or copy the link anytime on mobile."

  return (
    <AssessmentPanel aria-labelledby="public-assessment-title">
      <div className="flex min-w-0 flex-col gap-2.5 p-4 sm:gap-3 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {type ? (
              <Badge
                variant="outline"
                className="text-[11px] font-normal sm:text-xs sm:font-medium"
              >
                {type.label}
              </Badge>
            ) : null}
            <Badge
              variant="secondary"
              className="text-[11px] font-normal sm:text-xs sm:font-medium"
            >
              <VisibilityIcon className="size-3" aria-hidden="true" />
              {visibility.label}
            </Badge>
          </div>
          {paper.publishedAt ? (
            <p className="text-[11px] text-muted-foreground tabular-nums sm:text-xs">
              Published {formatAttemptDate(paper.publishedAt)}
            </p>
          ) : null}
        </div>

        <h1
          id="public-assessment-title"
          className="font-heading text-lg leading-snug font-semibold break-words sm:text-2xl lg:text-[1.75rem]"
        >
          {paper.title}
        </h1>

        {paper.summary && hasRichContent(paper.summary) ? (
          <RichContent
            html={paper.summary}
            className="max-w-3xl text-[13px] leading-relaxed text-muted-foreground sm:text-sm"
          />
        ) : null}

        <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-xs text-muted-foreground sm:text-[13px]">
          {taxonomyLine ? (
            <p className="min-w-0 break-words">{taxonomyLine}</p>
          ) : null}
          <p className="shrink-0 text-xs">{attribution}</p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 pt-0.5 sm:gap-2">
          {metadata.breakdownText ? (
            <span
              className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-muted/40 px-2.5 py-0.5 text-[11px] font-normal text-foreground/90 tabular-nums sm:py-1 sm:text-xs"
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
                  ? "inline-flex items-center gap-1.5 rounded-full border border-brand-amber-line bg-brand-amber-soft px-2.5 py-0.5 text-[11px] font-normal text-brand-amber-ink sm:py-1 sm:text-xs"
                  : "inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-muted/40 px-2.5 py-0.5 text-[11px] font-normal text-muted-foreground sm:py-1 sm:text-xs"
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

          <span className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-muted/40 px-2.5 py-0.5 text-[11px] font-normal text-muted-foreground sm:py-1 sm:text-xs">
            <CalculatorIcon className="size-3 shrink-0" aria-hidden="true" />
            {metadata.calculatorLabel}
          </span>
        </div>
      </div>

      <dl className="grid grid-cols-2 border-t border-border bg-muted/20 sm:grid-cols-4 [&>div]:min-w-0 [&>div]:border-border [&>div]:p-3.5 sm:[&>div]:px-6 sm:[&>div]:py-4 sm:[&>div+div]:border-l [&>div:nth-child(even)]:border-l [&>div:nth-child(n+3)]:border-t sm:[&>div:nth-child(n+3)]:border-t-0">
        <div>
          <dt className="text-[11px] text-muted-foreground sm:text-xs">
            Questions
          </dt>
          <dd className="mt-0.5 text-[15px] font-semibold tabular-nums sm:mt-1 sm:text-lg">
            {formatNumber(paper.questionCount)}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] text-muted-foreground sm:text-xs">
            Duration
          </dt>
          <dd className="mt-0.5 text-[15px] font-semibold tabular-nums sm:mt-1 sm:text-lg">
            {paper.durationMinutes
              ? `${formatNumber(paper.durationMinutes)} min`
              : "Untimed"}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] text-muted-foreground sm:text-xs">
            Marks
          </dt>
          <dd className="mt-0.5 text-[15px] font-semibold tabular-nums sm:mt-1 sm:text-lg">
            {paper.totalMarks === null ? "—" : formatNumber(paper.totalMarks)}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] text-muted-foreground sm:text-xs">
            Cohort attempts
          </dt>
          <dd className="mt-0.5 text-[15px] font-semibold tabular-nums sm:mt-1 sm:text-lg">
            {formatNumber(paper.attemptsCount)}
          </dd>
          {paper.avgScorePercentage !== null ? (
            <dd className="mt-0.5 text-[11px] text-muted-foreground tabular-nums sm:mt-1 sm:text-xs">
              Average score: {formatNumber(paper.avgScorePercentage)}%
            </dd>
          ) : null}
        </div>
      </dl>

      <div className="flex flex-col gap-3 border-t border-border p-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-4">
        <div className="min-w-0 space-y-1.5">
          <p className="text-xs leading-relaxed text-muted-foreground">
            {helperCopy}
          </p>
          <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-muted-foreground sm:text-xs lg:hidden">
            <MonitorIcon
              className="mt-0.5 size-3.5 shrink-0"
              aria-hidden="true"
            />
            <span>{mobileCbtNote}</span>
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {openInWorkspaceSlug ? (
            <Link
              href={workspaceRoutes.mockTests.detail(
                openInWorkspaceSlug,
                paper.id
              )}
              className={buttonVariants({
                className: "h-10 px-4 text-[13px] sm:h-11 sm:text-sm",
              })}
            >
              <PlayIcon data-icon="inline-start" aria-hidden="true" />
              Open in Workspace
            </Link>
          ) : signedIn ? (
            <>
              {canClone && cloneWorkspaceSlug ? (
                <Button
                  variant={canTakeDirectly ? "outline" : "default"}
                  className="h-10 px-3.5 text-[13px] sm:h-11 sm:px-4 sm:text-sm"
                  disabled={cloning}
                  onClick={onCloneAndStart}
                >
                  <CopyIcon data-icon="inline-start" aria-hidden="true" />
                  {cloning ? "Cloning…" : cloneLabel}
                </Button>
              ) : null}
              {canTakeDirectly && takeWorkspaceSlug ? (
                <StartAttemptButton
                  workspaceSlug={takeWorkspaceSlug}
                  assessmentId={paper.id}
                  community
                  label="Take Assessment"
                  className="h-10 px-4 text-[13px] sm:h-11 sm:text-sm"
                />
              ) : (
                <Link
                  href="/tools"
                  className={buttonVariants({
                    variant: "outline",
                    className: "h-10 px-4 text-[13px] sm:h-11 sm:text-sm",
                  })}
                >
                  Enable Assessments
                </Link>
              )}
            </>
          ) : (
            <Link
              href={`/login?next=${encodeURIComponent(workspaceRoutes.mockTests.share(paper.id))}`}
              className={buttonVariants({
                className: "h-10 px-4 text-[13px] sm:h-11 sm:text-sm",
              })}
            >
              Sign in to take assessment
            </Link>
          )}
        </div>
      </div>
    </AssessmentPanel>
  )
}
