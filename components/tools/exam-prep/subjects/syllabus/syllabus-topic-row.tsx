"use client"

import { memo, useRef, useEffect, useCallback, useState } from "react"
import { useSortable } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { StarIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Checkbox } from "@/components/ui/checkbox"
import {
  getRequiredRevisions,
  getRequiredPractices,
  getRequiredTests,
} from "@/lib/tools/exam-prep/progress/rules"
import { cn } from "@/lib/utils"
import type { BaseTopic } from "@/types/progressapp/domain"
import type { SubjectProgressPolicy } from "@/lib/tools/exam-prep/progress/policy"

import { SyllabusDragHandle } from "./syllabus-drag-handle"
import { highYieldBadgeClass } from "../shared-styles"
import { SyllabusItemActions } from "./syllabus-item-actions"
import {
  getTopicStageCount,
  type SyllabusItemUpdate,
  type SyllabusStage,
} from "./syllabus-model"
import { TopicProgressStepper } from "./topic-progress-stepper"
import type { NavigationTarget } from "../recommendations"

type SyllabusTopicRowProps = {
  chapterId: string
  topic: BaseTopic
  progressPolicy?: SubjectProgressPolicy
  stage: SyllabusStage
  pending: boolean
  isNavigationTarget?: boolean
  onNavigationComplete?: () => void
  onProgress: (
    chapterId: string,
    topic: BaseTopic,
    value: boolean | number
  ) => void
  onUpdate: (
    chapterId: string,
    topicId: string,
    update: SyllabusItemUpdate
  ) => Promise<void>
  onDelete: (chapterId: string, topicId: string) => Promise<void>
}

export const SyllabusTopicRow = memo(function SyllabusTopicRow({
  chapterId,
  topic,
  progressPolicy,
  stage,
  pending,
  isNavigationTarget = false,
  onNavigationComplete,
  onProgress,
  onUpdate,
  onDelete,
}: SyllabusTopicRowProps) {
  const {
    attributes,
    isDragging,
    listeners,
    setNodeRef,
    transform,
    transition,
  } = useSortable({ id: topic.id })

  const [highlighted, setHighlighted] = useState(false)
  const localRef = useRef<HTMLDivElement | null>(null)

  const handleCheckedChange = useCallback(
    (checked: boolean | "indeterminate") => {
      onProgress(chapterId, topic, checked === true)
    },
    [onProgress, chapterId, topic]
  )

  const handleStepChange = useCallback(
    (nextCount: number) => {
      onProgress(chapterId, topic, nextCount)
    },
    [onProgress, chapterId, topic]
  )

  const handleRowUpdate = useCallback(
    (update: SyllabusItemUpdate) => onUpdate(chapterId, topic.id, update),
    [onUpdate, chapterId, topic.id]
  )

  const handleRowDelete = useCallback(
    () => onDelete(chapterId, topic.id),
    [onDelete, chapterId, topic.id]
  )

  const setCombinedRef = useCallback(
    (node: HTMLDivElement | null) => {
      localRef.current = node
      setNodeRef(node)
    },
    [setNodeRef]
  )

  useEffect(() => {
    let delayTimer: ReturnType<typeof setTimeout> | undefined
    let highlightTimer: ReturnType<typeof setTimeout> | undefined

    if (isNavigationTarget && onNavigationComplete) {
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
            onNavigationComplete()
          }, 2000)
        }
      }, 100)
    }

    return () => {
      if (delayTimer) clearTimeout(delayTimer)
      if (highlightTimer) clearTimeout(highlightTimer)
      setHighlighted(false)
    }
  }, [isNavigationTarget, onNavigationComplete])

  const count = getTopicStageCount(topic, stage)
  let required = 1
  if (stage === "revision")
    required = getRequiredRevisions(topic, progressPolicy)
  if (stage === "practice")
    required = getRequiredPractices(topic, progressPolicy)
  if (stage === "test") required = getRequiredTests(topic)

  const completed =
    stage === "learning" ? topic.learningStatus : count >= required
  return (
    <div
      ref={setCombinedRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "group/topic flex scroll-mt-28 flex-col gap-2 overflow-hidden rounded-xl border bg-card px-3 py-2.5 transition-all duration-300 hover:border-brand-violet-line hover:shadow-sm motion-reduce:transition-none sm:min-h-12 sm:flex-row sm:items-center sm:gap-2 sm:px-2 sm:py-0",
        completed && "border-success-line bg-success-soft/30",
        isDragging && "opacity-60 shadow-md",
        highlighted && "shadow-md ring-2 ring-brand-violet-line ring-offset-2"
      )}
    >
      <div className="hidden sm:order-1 sm:block">
        <SyllabusDragHandle
          listeners={listeners}
          attributes={attributes}
          label={`Reorder ${topic.name}`}
        />
      </div>

      <div className="flex items-start justify-between gap-2 sm:contents">
        <div className="flex min-w-0 flex-1 items-start gap-2 sm:order-2 sm:shrink sm:grow-0 sm:basis-auto sm:items-center">
          {stage === "learning" ? (
            <Checkbox
              checked={topic.learningStatus}
              onCheckedChange={handleCheckedChange}
              aria-describedby={
                pending ? `topic-saving-${topic.id}` : undefined
              }
              aria-label={`Mark ${topic.name} as learned`}
              className="mt-0.5 shrink-0 data-checked:!border-success data-checked:!bg-success data-checked:!text-success-foreground sm:mt-0 dark:data-checked:!bg-success"
            />
          ) : null}
          <span className="flex min-w-0 items-start gap-1.5 sm:items-center">
            <span
              className={cn(
                "line-clamp-2 text-sm leading-snug font-medium sm:truncate",
                completed && "text-success-ink"
              )}
            >
              {topic.name}
            </span>
            {topic.important ? (
              <>
                <StarIcon
                  className="mt-0.5 size-3.5 shrink-0 fill-current text-brand-amber-ink sm:hidden"
                  aria-hidden="true"
                />
                <span className="sr-only sm:hidden">High yield</span>
              </>
            ) : null}
          </span>
          {topic.important ? (
            <Badge
              variant="outline"
              className={cn(
                "hidden px-1.5 sm:inline-flex sm:px-2.5",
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
        </div>

        <div className="shrink-0 sm:order-4">
          <SyllabusItemActions
            kind="topic"
            hoverGroup="topic"
            name={topic.name}
            important={topic.important}
            onUpdate={handleRowUpdate}
            onDelete={handleRowDelete}
          />
        </div>
      </div>

      {stage === "learning" ? (
        <span
          id={`topic-saving-${topic.id}`}
          role={pending ? "status" : undefined}
          className="sr-only text-xs text-muted-foreground sm:not-sr-only sm:order-3 sm:flex-1 sm:text-right"
        >
          {pending ? "Saving…" : topic.learningStatus ? "Learned" : "Pending"}
        </span>
      ) : (
        <div className="flex items-center justify-between gap-2 pt-0.5 sm:contents">
          <span className="text-xs text-muted-foreground sm:hidden">
            {!topic.learningStatus
              ? "Learn first"
              : completed
                ? "Target met"
                : `${count}/${required} done`}
          </span>
          <TopicProgressStepper
            className="w-auto justify-end gap-1.5 sm:order-3 sm:flex-1"
            stage={stage}
            count={count}
            required={required}
            pending={pending}
            locked={!topic.learningStatus}
            onChange={handleStepChange}
          />
        </div>
      )}
    </div>
  )
})
