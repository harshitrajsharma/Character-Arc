"use client"

import {
  Suspense,
  memo,
  useMemo,
  useState,
  useRef,
  useCallback,
  useEffect,
  useSyncExternalStore,
} from "react"
import type { NavigationTarget } from "../recommendations"
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core"
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import {
  CalendarIcon,
  ChevronDownIcon,
  CircleCheckIcon,
  PlusIcon,
  StarIcon,
} from "lucide-react"
import { toast } from "sonner"

import { reorderTopicsAction } from "@/lib/tools/exam-prep/actions/syllabus-actions"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import type {
  BaseTopic,
  ChapterWithRelations,
} from "@/types/progressapp/domain"
import type { SubjectProgressPolicy } from "@/lib/tools/exam-prep/progress/policy"

import { AddSyllabusTopicRow } from "./add-syllabus-topic-row"
import { highYieldBadgeClass } from "../shared-styles"
import { SyllabusDragHandle } from "./syllabus-drag-handle"
import { SyllabusItemActions } from "./syllabus-item-actions"
import {
  getChapterStageProgress,
  type SyllabusItemUpdate,
  type SyllabusStage,
} from "./syllabus-model"
import { SyllabusTopicRow } from "./syllabus-topic-row"
import { ChapterTestCountBadge } from "../tests/chapter-test-count-badge"
import { ChapterTestView } from "../tests/chapter-test-view"
import { SubjectTestPlannerDialog } from "../tests/subject-test-planner-dialog"
import { useSubjectProgress } from "../subject-progress-context"

type SyllabusChapterCardProps = {
  workspaceSlug: string
  examId: string
  subjectId: string
  chapter: ChapterWithRelations
  progressPolicy?: SubjectProgressPolicy
  stage: SyllabusStage
  pendingTopicIds: ReadonlySet<string>
  navigationTarget?: NavigationTarget | null
  onNavigationComplete?: () => void
  onTopicsChange: (chapterId: string, topics: BaseTopic[]) => void
  onTopicProgress: (
    chapterId: string,
    topic: BaseTopic,
    value: boolean | number
  ) => void
  onChapterUpdate: (
    chapterId: string,
    update: SyllabusItemUpdate
  ) => Promise<void>
  onChapterDelete: (chapterId: string) => Promise<void>
  onTopicUpdate: (
    chapterId: string,
    topicId: string,
    update: SyllabusItemUpdate
  ) => Promise<void>
  onTopicDelete: (chapterId: string, topicId: string) => Promise<void>
  localDate?: string
}

export const SyllabusChapterCard = memo(function SyllabusChapterCard({
  workspaceSlug,
  examId,
  subjectId,
  chapter,
  progressPolicy,
  stage,
  pendingTopicIds,
  navigationTarget,
  onNavigationComplete,
  onTopicsChange,
  onTopicProgress,
  onChapterUpdate,
  onChapterDelete,
  onTopicUpdate,
  onTopicDelete,
  localDate,
}: SyllabusChapterCardProps) {
  const [isAddingTopic, setIsAddingTopic] = useState(false)
  const [isSchedulePlannerOpen, setIsSchedulePlannerOpen] = useState(false)
  const collapseKey = `exam-prep:chapter:${chapter.id}:collapsed`

  // Hydration-safe, effect-free collapse restore: the server snapshot is
  // always collapsed, then React re-renders from localStorage before paint.
  const subscribeToCollapse = useCallback((onStoreChange: () => void) => {
    window.addEventListener("storage", onStoreChange)
    return () => window.removeEventListener("storage", onStoreChange)
  }, [])
  const readCollapseSnapshot = useCallback(
    () => window.localStorage.getItem(collapseKey),
    [collapseKey]
  )
  const collapseServerSnapshot = useCallback(() => null, [])
  const storedCollapsed = useSyncExternalStore(
    subscribeToCollapse,
    readCollapseSnapshot,
    collapseServerSnapshot
  )
  const [expandedOverride, setExpandedOverride] = useState<boolean | null>(null)
  const expanded =
    expandedOverride ??
    (storedCollapsed === null ? false : storedCollapsed !== "true")

  const handleToggleExpand = useCallback(() => {
    const nextExpanded = !expanded
    setExpandedOverride(nextExpanded)
    window.localStorage.setItem(collapseKey, String(!nextExpanded))
  }, [expanded, collapseKey])

  const {
    attributes,
    isDragging,
    listeners,
    setNodeRef,
    transform,
    transition,
  } = useSortable({ id: chapter.id })
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )
  const progress = getChapterStageProgress(chapter, stage, progressPolicy)

  const isTargetChapter = navigationTarget?.chapterId === chapter.id
  const [highlighted, setHighlighted] = useState(false)
  const localRef = useRef<HTMLDivElement | null>(null)

  const setCombinedRef = useCallback(
    (node: HTMLDivElement | null) => {
      localRef.current = node
      setNodeRef(node)
    },
    [setNodeRef]
  )

  // Safe auto-expansion via useEffect with a timer to avoid render side effects or set-state-in-effect errors
  useEffect(() => {
    if (isTargetChapter && !expanded) {
      const timer = setTimeout(() => {
        setExpandedOverride(true)
      }, 50)
      return () => clearTimeout(timer)
    }
  }, [isTargetChapter, expanded])

  // Lifecycle-safe timer tracking for scroll and visual focus highlights (Finding 1)
  useEffect(() => {
    let delayTimer: ReturnType<typeof setTimeout> | undefined
    let highlightTimer: ReturnType<typeof setTimeout> | undefined

    if (
      isTargetChapter &&
      navigationTarget &&
      !navigationTarget.topicId &&
      expanded
    ) {
      delayTimer = setTimeout(() => {
        const element = localRef.current
        if (element) {
          const prefersReducedMotion = window.matchMedia(
            "(prefers-reduced-motion: reduce)"
          ).matches
          element.scrollIntoView({
            behavior: prefersReducedMotion ? "auto" : "smooth",
            block: "center",
          })
          setHighlighted(true)
          highlightTimer = setTimeout(() => {
            setHighlighted(false)
            onNavigationComplete?.()
          }, 2000)
        }
      }, 100)
    }

    return () => {
      if (delayTimer) clearTimeout(delayTimer)
      if (highlightTimer) clearTimeout(highlightTimer)
      setHighlighted(false)
    }
  }, [isTargetChapter, navigationTarget, expanded, onNavigationComplete])

  async function handleTopicDragEnd(event: DragEndEvent) {
    if (!event.over || event.active.id === event.over.id) return
    const oldIndex = chapter.topics.findIndex(
      (topic) => topic.id === event.active.id
    )
    const newIndex = chapter.topics.findIndex(
      (topic) => topic.id === event.over?.id
    )
    if (oldIndex < 0 || newIndex < 0) return

    const previousTopics = chapter.topics
    const nextTopics = arrayMove(previousTopics, oldIndex, newIndex).map(
      (topic, position) => ({ ...topic, position })
    )
    onTopicsChange(chapter.id, nextTopics)

    try {
      await reorderTopicsAction({
        workspaceSlug,
        chapterId: chapter.id,
        topicIds: nextTopics.map((topic) => topic.id),
      })
    } catch (error) {
      onTopicsChange(chapter.id, previousTopics)
      toast.error(
        error instanceof Error
          ? error.message
          : "Could not save the topic order."
      )
    }
  }

  const handleChapterActionsUpdate = useCallback(
    (update: SyllabusItemUpdate) => onChapterUpdate(chapter.id, update),
    [onChapterUpdate, chapter.id]
  )
  const handleChapterActionsDelete = useCallback(
    () => onChapterDelete(chapter.id),
    [onChapterDelete, chapter.id]
  )
  const handleOpenSchedulePlanner = useCallback(
    () => setIsSchedulePlannerOpen(true),
    []
  )
  const topicIds = useMemo(
    () => chapter.topics.map((topic) => topic.id),
    [chapter.topics]
  )

  return (
    <Card
      ref={setCombinedRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      size="sm"
      className={cn(
        "group/chapter scroll-mt-24 overflow-hidden transition-[border-color,box-shadow] duration-200 hover:border-brand-violet-line",
        isDragging && "opacity-60 shadow-lg",
        highlighted && "shadow-lg ring-2 ring-brand-violet-line ring-offset-2"
      )}
    >
      <CardHeader className="grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2 gap-y-2 px-3 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-center sm:gap-2 sm:px-(--card-spacing)">
        <div className="hidden sm:col-start-1 sm:row-start-1 sm:flex">
          <SyllabusDragHandle
            listeners={listeners}
            attributes={attributes}
            label={`Reorder ${chapter.name}`}
          />
        </div>
        <button
          type="button"
          className="col-start-1 row-start-1 min-w-0 py-1 text-left sm:col-start-2"
          onClick={handleToggleExpand}
          aria-expanded={expanded}
        >
          <CardTitle className="flex items-start gap-2 sm:items-center">
            <ChevronDownIcon
              className={cn(
                "mt-0.5 size-4 shrink-0 transition-transform duration-200 motion-reduce:transition-none sm:mt-0",
                !expanded && "-rotate-90"
              )}
              aria-hidden="true"
            />
            <span className="line-clamp-2 text-left text-[15px] leading-snug sm:truncate sm:text-base">
              {chapter.name}
            </span>
          </CardTitle>
        </button>
        <div className="contents sm:col-start-3 sm:row-start-1 sm:flex sm:items-center sm:gap-1">
          <div className="col-span-2 row-start-2 flex min-w-0 items-center justify-between gap-2 pl-6 sm:contents">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5 sm:flex-nowrap sm:gap-1">
              {stage === "test" ? (
                <Suspense fallback={<Badge variant="secondary">—</Badge>}>
                  <ChapterTestCountBadge chapterId={chapter.id} />
                </Suspense>
              ) : (
                <Badge
                  variant={progress === 100 ? "outline" : "secondary"}
                  className={cn(
                    progress === 100 &&
                      "border-success-line bg-success-soft text-success-ink"
                  )}
                >
                  {progress === 100 ? <CircleCheckIcon /> : null}
                  {progress}%
                </Badge>
              )}
              {chapter.important ? (
                <Badge
                  variant="outline"
                  className={cn(
                    "inline-flex px-1.5 sm:px-2.5",
                    highYieldBadgeClass
                  )}
                  title="High yield"
                  aria-label="High yield"
                >
                  <StarIcon className="fill-current" aria-hidden="true" />
                  <span className="sr-only">High yield</span>
                  <span className="hidden sm:inline">High yield</span>
                </Badge>
              ) : null}
              <span className="text-xs whitespace-nowrap text-muted-foreground sm:hidden">
                {chapter.topics.length}{" "}
                {chapter.topics.length === 1 ? "topic" : "topics"}
              </span>
            </div>

            {stage !== "test" ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 shrink-0 rounded-full px-2.5 text-xs sm:hidden"
                onClick={() => {
                  setExpandedOverride(true)
                  window.localStorage.setItem(collapseKey, "false")
                  setIsAddingTopic(true)
                }}
                aria-label={`Add topic to ${chapter.name}`}
              >
                <PlusIcon className="size-3.5" aria-hidden="true" />
                Topic
              </Button>
            ) : null}
          </div>

          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="hidden sm:inline-flex"
                  onClick={() => setIsSchedulePlannerOpen(true)}
                  aria-label={`Configure test schedule for ${chapter.name}`}
                >
                  <CalendarIcon className="h-4 w-4" />
                </Button>
              }
            />
            <TooltipContent>Schedule Test</TooltipContent>
          </Tooltip>
          {stage !== "test" ? (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="hidden sm:inline-flex"
                    onClick={() => {
                      setExpandedOverride(true)
                      window.localStorage.setItem(collapseKey, "false")
                      setIsAddingTopic(true)
                    }}
                    aria-label={`Add topic to ${chapter.name}`}
                  >
                    <PlusIcon />
                  </Button>
                }
              />
              <TooltipContent>Add Topic</TooltipContent>
            </Tooltip>
          ) : null}
          <div className="col-start-2 row-start-1 self-start sm:self-auto">
            <SyllabusItemActions
              kind="chapter"
              hoverGroup="chapter"
              name={chapter.name}
              important={chapter.important}
              onUpdate={handleChapterActionsUpdate}
              onDelete={handleChapterActionsDelete}
              onScheduleTest={handleOpenSchedulePlanner}
            />
          </div>
        </div>
      </CardHeader>
      {expanded ? (
        <CardContent className="flex animate-in flex-col gap-2 px-2.5 pb-3 duration-200 fade-in-0 slide-in-from-top-2 sm:gap-3 sm:px-4">
          {stage === "test" ? (
            <ChapterTestView
              workspaceSlug={workspaceSlug}
              examId={examId}
              subjectId={subjectId}
              chapterId={chapter.id}
              targetTests={progressPolicy?.chapterTestTarget ?? 1}
              localDate={localDate}
            />
          ) : (
            <>
              {isAddingTopic ? (
                <AddSyllabusTopicRow
                  workspaceSlug={workspaceSlug}
                  examId={examId}
                  chapterId={chapter.id}
                  onDone={() => setIsAddingTopic(false)}
                  onCreated={(topic) =>
                    onTopicsChange(chapter.id, [
                      ...chapter.topics,
                      { ...topic, position: chapter.topics.length },
                    ])
                  }
                />
              ) : null}
              {chapter.topics.length > 0 ? (
                <DndContext
                  id={`dnd-context-topics-${chapter.id}`}
                  sensors={sensors}
                  collisionDetection={closestCenter}
                  onDragEnd={handleTopicDragEnd}
                >
                  <SortableContext
                    items={topicIds}
                    strategy={verticalListSortingStrategy}
                  >
                    <div className="flex flex-col gap-2">
                      {chapter.topics.map((topic) => (
                        <SyllabusTopicRow
                          key={topic.id}
                          chapterId={chapter.id}
                          topic={topic}
                          progressPolicy={progressPolicy}
                          stage={stage}
                          pending={pendingTopicIds.has(topic.id)}
                          isNavigationTarget={
                            navigationTarget?.topicId === topic.id
                          }
                          onNavigationComplete={onNavigationComplete}
                          onProgress={onTopicProgress}
                          onUpdate={onTopicUpdate}
                          onDelete={onTopicDelete}
                        />
                      ))}
                    </div>
                  </SortableContext>
                </DndContext>
              ) : !isAddingTopic ? (
                <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed p-6">
                  <p className="text-center text-sm text-muted-foreground">
                    Add the first topic to start tracking this chapter.
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setIsAddingTopic(true)}
                  >
                    <PlusIcon className="mr-2 h-4 w-4" />
                    Add Topic
                  </Button>
                </div>
              ) : null}
            </>
          )}
        </CardContent>
      ) : null}

      {isSchedulePlannerOpen ? (
        <ChapterSchedulePlanner
          workspaceSlug={workspaceSlug}
          examId={examId}
          onOpenChange={setIsSchedulePlannerOpen}
          subjectId={subjectId}
          chapterId={chapter.id}
        />
      ) : null}
    </Card>
  )
})

function ChapterSchedulePlanner({
  workspaceSlug,
  examId,
  subjectId,
  chapterId,
  onOpenChange,
}: {
  workspaceSlug: string
  examId: string
  subjectId: string
  chapterId: string
  onOpenChange: (open: boolean) => void
}) {
  const { subject, upsertScheduledTest } = useSubjectProgress()
  return (
    <SubjectTestPlannerDialog
      workspaceSlug={workspaceSlug}
      examId={examId}
      open
      onOpenChange={onOpenChange}
      subjectId={subjectId}
      subjectName={subject.name}
      chapters={subject.chapters}
      defaultChapterId={chapterId}
      onSuccess={upsertScheduledTest}
    />
  )
}
