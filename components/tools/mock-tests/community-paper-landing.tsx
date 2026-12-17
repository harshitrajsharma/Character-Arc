"use client"

import { Suspense, useEffect, useRef, useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  AlertTriangleIcon,
  ArrowLeftIcon,
  AwardIcon,
  CheckIcon,
  ChevronDownIcon,
  FileTextIcon,
  LayersIcon,
  Link2Icon,
  TrophyIcon,
} from "lucide-react"
import { toast } from "sonner"

import { CharacterArcMark } from "@/components/brand/character-arc-logo"
import { UrlPagination } from "@/components/shared/url-pagination"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { formatAttemptDate } from "@/lib/dates/attempt-date"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import type {
  CommunityLeaderboardPage,
  CommunityPaperDetailView,
} from "@/lib/tools/definitions/mock-tests/repository"
import { cloneAssessmentAction } from "@/lib/tools/mock-tests/actions/assessment-actions"
import {
  formatDuration,
  formatNumber,
} from "@/lib/tools/mock-tests/kind-labels"
import { computeSectionStats } from "@/lib/tools/mock-tests/share-page-model"
import { cn } from "@/lib/utils"
import { AssessmentPanel } from "./detail/assessment-panel"
import { TestProfileHeroCard } from "./detail/test-profile-hero-card"
import { AssessmentInstructionContent } from "./editor/assessment-instruction-content"
import { hasRichContent } from "./editor/html-utils"

function formatLeaderboardDuration(seconds: number | null) {
  if (seconds === null || seconds <= 0) return "—"
  return formatDuration(seconds)
}

function formatLeaderboardDate(iso: string | null) {
  if (!iso) return "—"
  return formatAttemptDate(iso)
}

function rankBadgeClasses(rank: number) {
  if (rank === 1) {
    return "border-brand-amber-line bg-brand-amber-soft text-brand-amber-ink"
  }
  if (rank === 2) {
    return "border-border bg-secondary text-secondary-foreground"
  }
  if (rank === 3) {
    return "border-brand-violet-line bg-brand-violet-soft text-brand-violet-ink"
  }
  return "border-transparent text-muted-foreground"
}

export function CommunityPaperLanding({
  paper,
  leaderboard,
  takeWorkspaceSlug,
  cloneWorkspaceSlug,
  cloneWorkspaceIsPersonal = false,
  navigationWorkspaceSlug,
  isAuthorOrInSameWorkspace,
  signedIn,
}: {
  paper: CommunityPaperDetailView
  leaderboard: CommunityLeaderboardPage
  takeWorkspaceSlug?: string
  cloneWorkspaceSlug?: string
  cloneWorkspaceIsPersonal?: boolean
  navigationWorkspaceSlug?: string
  isAuthorOrInSameWorkspace: boolean
  signedIn: boolean
}) {
  const router = useRouter()
  const [isCloningPending, startTransition] = useTransition()
  const [cloning, setCloning] = useState(false)
  const [copied, setCopied] = useState(false)
  const [instructionsOpen, setInstructionsOpen] = useState(true)
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
    }
  }, [])

  const handleCopyLink = async () => {
    try {
      if (!navigator?.clipboard?.writeText) {
        toast.error(
          "Clipboard is unavailable here. Copy the URL from your browser address bar."
        )
        return
      }
      await navigator.clipboard.writeText(window.location.href)
      setCopied(true)
      toast.success("Assessment link copied!")
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
      copyTimerRef.current = setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error("Failed to copy link. Copy the URL from your address bar.")
    }
  }

  const handleCloneAndStart = () => {
    if (!cloneWorkspaceSlug) {
      toast.error("No active workspace found to clone this assessment.")
      return
    }

    setCloning(true)
    startTransition(async () => {
      try {
        const result = await cloneAssessmentAction({
          workspaceSlug: cloneWorkspaceSlug,
          sourceAssessmentId: paper.id,
        })
        toast.success(
          cloneWorkspaceIsPersonal
            ? "Assessment cloned to your workspace as draft!"
            : "Assessment cloned to workspace as draft!"
        )
        router.push(
          workspaceRoutes.mockTests.detail(
            cloneWorkspaceSlug,
            result.assessmentId
          )
        )
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : "Failed to clone assessment."
        )
        setCloning(false)
      }
    })
  }

  const sectionStats = computeSectionStats(
    paper.sections,
    paper.questionsPreview
  )
  const backHref = navigationWorkspaceSlug
    ? workspaceRoutes.mockTests.home(navigationWorkspaceSlug)
    : "/tools"
  const backLabel = navigationWorkspaceSlug
    ? "Back to Assessments"
    : "Learning features"
  const instructionsText =
    paper.instructions && hasRichContent(paper.instructions)
      ? paper.instructions.trim()
      : ""

  return (
    <div className="space-y-6 pb-10 font-sans text-foreground antialiased sm:space-y-8 sm:pb-12">
      {/* Top navigation / public brand header */}
      <header className="flex min-w-0 flex-wrap items-center justify-between gap-2.5 sm:gap-3">
        {signedIn ? (
          <Link
            href={backHref}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full px-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground sm:gap-2 sm:text-sm"
          >
            <ArrowLeftIcon className="size-3.5 sm:size-4" aria-hidden="true" />
            <span>{backLabel}</span>
          </Link>
        ) : (
          <Link
            href="/"
            className="inline-flex min-h-9 items-center gap-2 rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/40 sm:gap-2.5"
            aria-label="Character Arc home"
          >
            <CharacterArcMark />
            <span className="font-heading text-sm font-semibold tracking-tight text-foreground sm:text-base">
              Character Arc
            </span>
          </Link>
        )}

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-9 gap-1.5 rounded-full px-3 text-xs font-medium"
            onClick={handleCopyLink}
          >
            {copied ? (
              <CheckIcon
                className="size-3.5 text-success-ink"
                aria-hidden="true"
              />
            ) : (
              <Link2Icon className="size-3.5" aria-hidden="true" />
            )}
            {copied ? "Copied" : "Copy Link"}
          </Button>
          {!signedIn ? (
            <Link
              href={`/login?next=${encodeURIComponent(workspaceRoutes.mockTests.share(paper.id))}`}
              className={buttonVariants({
                variant: "ghost",
                size: "sm",
                className: "h-9 rounded-full px-3 text-xs font-medium",
              })}
            >
              Sign in
            </Link>
          ) : null}
        </div>
      </header>

      {/* Hero summary & pre-test metadata */}
      <TestProfileHeroCard
        mode="public"
        paper={paper}
        takeWorkspaceSlug={takeWorkspaceSlug}
        cloneWorkspaceSlug={cloneWorkspaceSlug}
        cloneWorkspaceIsPersonal={cloneWorkspaceIsPersonal}
        navigationWorkspaceSlug={navigationWorkspaceSlug}
        isAuthorOrInSameWorkspace={isAuthorOrInSameWorkspace}
        signedIn={signedIn}
        cloning={cloning || isCloningPending}
        onCloneAndStart={handleCloneAndStart}
      />

      {/* Dedicated candidate instructions & rules */}
      {instructionsText ? (
        <Collapsible
          open={instructionsOpen}
          onOpenChange={setInstructionsOpen}
        >
          <AssessmentPanel aria-labelledby="share-instructions-heading">
            <CollapsibleTrigger className="flex min-h-11 w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors outline-none hover:bg-muted/30 focus-visible:ring-3 focus-visible:ring-ring/30 sm:px-6 sm:py-3.5">
              <div className="flex min-w-0 items-center gap-2">
                <FileTextIcon
                  className="size-4 shrink-0 text-brand-violet-ink"
                  aria-hidden="true"
                />
                <h2
                  id="share-instructions-heading"
                  className="font-heading text-sm font-semibold tracking-tight sm:text-base"
                >
                  Instructions &amp; Rules
                </h2>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <span>{instructionsOpen ? "Collapse" : "Read rules"}</span>
                <ChevronDownIcon
                  className={cn(
                    "size-3.5 transition-transform duration-200 motion-reduce:transition-none",
                    instructionsOpen ? "rotate-180" : "rotate-0"
                  )}
                  aria-hidden="true"
                />
              </span>
            </CollapsibleTrigger>
            <CollapsibleContent
              keepMounted
              className="border-t border-border px-4 py-3.5 data-closed:hidden sm:px-6 sm:py-5"
            >
              <AssessmentInstructionContent
                content={instructionsText}
                className="max-w-3xl text-[13px] leading-relaxed text-muted-foreground sm:text-sm [&_h1]:text-foreground [&_h2]:text-foreground [&_h3]:text-foreground [&_strong]:text-foreground"
              />
            </CollapsibleContent>
          </AssessmentPanel>
        </Collapsible>
      ) : null}

      {/* Syllabus & section structure */}
      {sectionStats.sections.length > 0 ? (
        <section
          aria-labelledby="share-sections-heading"
          className="space-y-3 sm:space-y-4"
        >
          <div className="flex items-center justify-between gap-3">
            <h2
              id="share-sections-heading"
              className="flex items-center gap-2 font-heading text-[15px] font-semibold tracking-tight sm:text-lg"
            >
              <LayersIcon
                className="size-4 shrink-0 text-brand-violet-ink"
                aria-hidden="true"
              />
              <span>Syllabus &amp; Section Structure</span>
            </h2>
            <span className="shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums sm:text-xs">
              {sectionStats.sections.length}{" "}
              {sectionStats.sections.length === 1 ? "section" : "sections"}
            </span>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2 sm:gap-3">
            {sectionStats.sections.map((section, idx) => (
              <div
                key={section.key || idx}
                className="flex min-w-0 flex-col justify-between gap-2 rounded-2xl border border-border bg-card p-3.5 sm:gap-2.5 sm:p-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] tracking-wider text-muted-foreground uppercase tabular-nums sm:text-xs">
                      Section {idx + 1}
                    </span>
                    <span className="font-mono text-[11px] text-muted-foreground tabular-nums sm:text-xs">
                      {formatNumber(section.questionCount)}{" "}
                      {section.questionCount === 1 ? "Q" : "Qs"} ·{" "}
                      {formatNumber(section.totalMarks)}{" "}
                      {section.totalMarks === 1 ? "Mark" : "Marks"}
                    </span>
                  </div>
                  <h3 className="text-[13px] font-medium break-words text-foreground sm:text-sm sm:font-semibold">
                    {section.title}
                  </h3>
                  {section.description ? (
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {section.description}
                    </p>
                  ) : null}
                </div>

                {section.hasNegativeMarking ? (
                  <p className="inline-flex items-center gap-1 text-[11px] font-medium text-brand-amber-ink sm:text-xs">
                    <AlertTriangleIcon
                      className="size-3 shrink-0"
                      aria-hidden="true"
                    />
                    <span>Negative marking applies</span>
                  </p>
                ) : null}
              </div>
            ))}
          </div>

          {sectionStats.unassigned.questionCount > 0 ? (
            <p className="text-xs text-muted-foreground tabular-nums">
              Additional unsectioned questions:{" "}
              {formatNumber(sectionStats.unassigned.questionCount)}{" "}
              {sectionStats.unassigned.questionCount === 1 ? "Q" : "Qs"} ·{" "}
              {formatNumber(sectionStats.unassigned.totalMarks)}{" "}
              {sectionStats.unassigned.totalMarks === 1 ? "Mark" : "Marks"}
            </p>
          ) : null}
        </section>
      ) : null}

      {/* Assessment Leaderboard */}
      <section
        aria-labelledby="share-leaderboard-heading"
        className="space-y-3 sm:space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="share-leaderboard-heading"
              tabIndex={-1}
              className="flex scroll-mt-10 items-center gap-2 font-heading text-[15px] font-semibold tracking-tight outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-lg"
            >
              <TrophyIcon
                className="size-4 shrink-0 text-brand-amber-ink"
                aria-hidden="true"
              />
              <span>Assessment Leaderboard</span>
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Released scores from candidates who opted into public rankings.
            </p>
          </div>
          {leaderboard.total > 0 ? (
            <span className="shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums sm:text-xs">
              {formatNumber(leaderboard.total)} ranked
            </span>
          ) : null}
        </div>

        {leaderboard.total === 0 || leaderboard.items.length === 0 ? (
          <AssessmentPanel className="p-7 text-center sm:p-10">
            <AwardIcon
              className="mx-auto mb-2.5 size-7 text-muted-foreground/60 sm:mb-3 sm:size-8"
              aria-hidden="true"
            />
            <h3 className="text-[13px] font-semibold text-foreground sm:text-sm">
              No ranked attempts yet
            </h3>
            <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">
              Evaluated attempts opted into the leaderboard will appear here
              once results are released.
            </p>
          </AssessmentPanel>
        ) : (
          <AssessmentPanel>
            <div className="divide-y divide-border">
              <div className="hidden bg-muted/40 px-6 py-3 font-mono text-[11px] font-medium tracking-wider text-muted-foreground uppercase md:grid md:grid-cols-[72px_minmax(0,1.5fr)_130px_100px_120px] md:items-center md:gap-4">
                <div>Rank</div>
                <div>Candidate</div>
                <div className="text-right">Score</div>
                <div className="text-right">Time taken</div>
                <div className="text-right">Attempt date</div>
              </div>

              {leaderboard.items.map((entry) => (
                <div
                  key={entry.rowKey}
                  data-current-user={entry.isCurrentUser ? "true" : undefined}
                  className={cn(
                    "grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-1 px-3.5 py-3 text-[13px] transition-colors md:grid-cols-[72px_minmax(0,1.5fr)_130px_100px_120px] md:gap-4 md:px-6 md:py-3.5 md:text-sm",
                    entry.isCurrentUser
                      ? "bg-brand-violet-soft/60 ring-1 ring-inset ring-brand-violet-line"
                      : "hover:bg-muted/20"
                  )}
                >
                  {/* Rank badge */}
                  <div className="shrink-0">
                    <span
                      className={cn(
                        "inline-flex size-6 items-center justify-center rounded-full border font-mono text-[11px] tabular-nums sm:size-7 sm:text-xs",
                        entry.rank <= 3 ? "font-semibold" : "font-medium",
                        rankBadgeClasses(entry.rank)
                      )}
                    >
                      #{entry.rank}
                    </span>
                  </div>

                  {/* Candidate avatar + name */}
                  <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
                    <div className="flex size-5.5 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted text-[9px] font-semibold text-muted-foreground sm:size-6 sm:text-[10px]">
                      {entry.userAvatarUrl ? (
                        <img
                          src={entry.userAvatarUrl}
                          alt=""
                          className="size-full object-cover"
                        />
                      ) : (
                        entry.userName.slice(0, 2).toUpperCase()
                      )}
                    </div>
                    <span className="truncate font-medium text-foreground">
                      {entry.userName}
                    </span>
                    {entry.isCurrentUser ? (
                      <Badge
                        variant="secondary"
                        className="shrink-0 border border-brand-violet-line bg-brand-violet-soft px-1.5 py-0 text-[10px] font-medium text-brand-violet-ink sm:text-[11px] sm:font-semibold"
                      >
                        You
                      </Badge>
                    ) : null}
                  </div>

                  {/* Score */}
                  <div className="text-right font-mono text-xs tabular-nums sm:text-sm">
                    <span className="font-semibold text-foreground">
                      {entry.score === null ? "—" : formatNumber(entry.score)}
                    </span>
                    <span className="text-[11px] text-muted-foreground sm:text-xs">
                      {entry.maxScore !== null
                        ? ` / ${formatNumber(entry.maxScore)}`
                        : ""}
                    </span>
                    {entry.percentage !== null ? (
                      <span className="ml-1 text-[11px] font-medium text-success-ink sm:ml-1.5 sm:text-xs sm:font-semibold">
                        ({entry.percentage}%)
                      </span>
                    ) : null}
                  </div>

                  {/* Time & Date: grouped in row 2 below md, unboxed to cols 4 & 5 on md+ */}
                  <div className="col-span-2 col-start-2 flex items-center gap-2 font-mono text-[11px] text-muted-foreground tabular-nums md:contents md:text-xs">
                    <span className="md:text-right">
                      {formatLeaderboardDuration(entry.timeSpentSeconds)}
                    </span>
                    <span aria-hidden="true" className="md:hidden">
                      ·
                    </span>
                    <span className="md:text-right">
                      {formatLeaderboardDate(entry.submittedAt)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
            <Suspense fallback={null}>
              <UrlPagination
                pagination={leaderboard}
                pathname={workspaceRoutes.mockTests.share(paper.id)}
                queryKey="leaderboardPage"
                unit="entries"
                headingId="share-leaderboard-heading"
              />
            </Suspense>
          </AssessmentPanel>
        )}
      </section>
    </div>
  )
}
