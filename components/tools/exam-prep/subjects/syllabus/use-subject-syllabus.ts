"use client"

import { useCallback, useLayoutEffect, useRef, useState } from "react"
import {
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core"
import { arrayMove, sortableKeyboardCoordinates } from "@dnd-kit/sortable"
import { toast } from "sonner"

import {
  deleteSyllabusItemAction,
  reorderChaptersAction,
  setTopicProgressAction,
  updateSyllabusItemAction,
  updateTopicStageAction,
} from "@/lib/tools/exam-prep/actions/syllabus-actions"
import {
  celebrateChapterCompletion,
  celebrateTopicCompletion,
} from "@/lib/ui/confetti"
import type { BaseTopic } from "@/types/progressapp/domain"

import {
  applyTopicUpdate,
  type SyllabusItemUpdate,
  type SyllabusStage,
} from "./syllabus-model"
import { useSubjectProgress } from "../subject-progress-context"
import { createTopicProgressQueue } from "./topic-progress-queue"

export function useSubjectSyllabus(
  workspaceSlug: string,
  stage: SyllabusStage,
  onStageChange: (stage: SyllabusStage) => void
) {
  const { subject, updateChapters } = useSubjectProgress()
  const setStage = onStageChange
  const chapters = subject.chapters
  const chaptersRef = useRef(chapters)
  const stageRef = useRef(stage)
  useLayoutEffect(() => {
    chaptersRef.current = chapters
    stageRef.current = stage
  }, [chapters, stage])
  const [pendingTopicsByChapter, setPendingTopicsByChapter] = useState<
    ReadonlyMap<string, ReadonlySet<string>>
  >(() => new Map())
  const chapterSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )

  const updateTopics = useCallback(
    (chapterId: string, topics: BaseTopic[]) => {
      updateChapters((current) =>
        current.map((chapter) =>
          chapter.id === chapterId ? { ...chapter, topics } : chapter
        )
      )
    },
    [updateChapters]
  )

  const handleChapterDragEnd = useCallback(
    async (event: DragEndEvent) => {
      if (!event.over || event.active.id === event.over.id) return
      const currentChapters = chaptersRef.current
      const oldIndex = currentChapters.findIndex(
        (chapter) => chapter.id === event.active.id
      )
      const newIndex = currentChapters.findIndex(
        (chapter) => chapter.id === event.over?.id
      )
      if (oldIndex < 0 || newIndex < 0) return

      const previousChapters = currentChapters
      const nextChapters = arrayMove(currentChapters, oldIndex, newIndex).map(
        (chapter, position) => ({ ...chapter, position })
      )
      updateChapters(nextChapters)

      try {
        await reorderChaptersAction({
          workspaceSlug,
          subjectId: subject.id,
          chapterIds: nextChapters.map((chapter) => chapter.id),
        })
      } catch (error) {
        updateChapters(previousChapters)
        toast.error(
          error instanceof Error
            ? error.message
            : "Could not save the chapter order."
        )
      }
    },
    [subject.id, updateChapters, workspaceSlug]
  )

  const handleChapterUpdate = useCallback(
    async (chapterId: string, update: SyllabusItemUpdate) => {
      const previousChapter = chaptersRef.current.find(
        (chapter) => chapter.id === chapterId
      )
      if (!previousChapter) return

      updateChapters((current) =>
        current.map((chapter) =>
          chapter.id === chapterId ? { ...chapter, ...update } : chapter
        )
      )
      try {
        await updateSyllabusItemAction({
          workspaceSlug,
          kind: "chapter",
          id: chapterId,
          name: update.name,
          important: update.important,
        })
      } catch (error) {
        updateChapters((current) =>
          current.map((chapter) =>
            chapter.id === chapterId
              ? {
                  ...chapter,
                  name: previousChapter.name,
                  important: previousChapter.important,
                }
              : chapter
          )
        )
        toast.error(
          error instanceof Error
            ? error.message
            : "Could not update the chapter."
        )
        throw error
      }
    },
    [updateChapters, workspaceSlug]
  )

  const handleChapterDelete = useCallback(
    async (chapterId: string) => {
      const previousChapters = chaptersRef.current
      updateChapters((current) =>
        current.filter((chapter) => chapter.id !== chapterId)
      )

      try {
        await deleteSyllabusItemAction({
          workspaceSlug,
          kind: "chapter",
          id: chapterId,
        })
      } catch (error) {
        updateChapters(previousChapters)
        toast.error(
          error instanceof Error
            ? error.message
            : "Could not delete the chapter."
        )
        throw error
      }
    },
    [updateChapters, workspaceSlug]
  )

  const handleTopicUpdate = useCallback(
    async (chapterId: string, topicId: string, update: SyllabusItemUpdate) => {
      const chapter = chaptersRef.current.find(
        (candidate) => candidate.id === chapterId
      )
      const previousTopic = chapter?.topics.find(
        (topic) => topic.id === topicId
      )
      if (!chapter || !previousTopic) return

      updateTopics(
        chapterId,
        chapter.topics.map((topic) =>
          topic.id === topicId ? applyTopicUpdate(topic, update) : topic
        )
      )
      try {
        await updateSyllabusItemAction({
          workspaceSlug,
          kind: "topic",
          id: topicId,
          name: update.name,
          important: update.important,
        })
      } catch (error) {
        updateChapters((current) =>
          current.map((currentChapter) =>
            currentChapter.id === chapterId
              ? {
                  ...currentChapter,
                  topics: currentChapter.topics.map((topic) =>
                    topic.id === topicId ? previousTopic : topic
                  ),
                }
              : currentChapter
          )
        )
        toast.error(
          error instanceof Error ? error.message : "Could not update the topic."
        )
        throw error
      }
    },
    [updateChapters, updateTopics, workspaceSlug]
  )

  const handleTopicDelete = useCallback(
    async (chapterId: string, topicId: string) => {
      const previousTopics = chaptersRef.current.find(
        (chapter) => chapter.id === chapterId
      )?.topics
      if (!previousTopics) return

      updateTopics(
        chapterId,
        previousTopics.filter((topic) => topic.id !== topicId)
      )
      try {
        await deleteSyllabusItemAction({
          workspaceSlug,
          kind: "topic",
          id: topicId,
        })
      } catch (error) {
        updateTopics(chapterId, previousTopics)
        toast.error(
          error instanceof Error ? error.message : "Could not delete the topic."
        )
        throw error
      }
    },
    [updateTopics, workspaceSlug]
  )

  const celebrateLearned = useCallback(
    ({ chapterId, topicId }: { chapterId: string; topicId: string }) => {
      const chapter = chaptersRef.current.find((item) => item.id === chapterId)
      const topic = chapter?.topics.find((item) => item.id === topicId)
      if (!chapter || !topic) return
      if (
        chapter.topics.every(
          (item) => item.id === topicId || item.learningStatus
        )
      ) {
        celebrateChapterCompletion()
        toast.success(`${chapter.name} complete!`, {
          description: "Every topic in this chapter is learned.",
        })
      } else {
        celebrateTopicCompletion()
        toast.success(`${topic.name} learned`, {
          description: "Nice work. Keep the momentum going.",
        })
      }
    },
    []
  )

  const setTopicPendingState = useCallback(
    (chapterId: string, topicId: string, isPending: boolean) => {
      setPendingTopicsByChapter((current) => {
        const existing = current.get(chapterId)
        if ((existing?.has(topicId) ?? false) === isPending) return current
        const topicIds = new Set(existing)
        if (isPending) topicIds.add(topicId)
        else topicIds.delete(topicId)
        const next = new Map(current)
        if (topicIds.size > 0) next.set(chapterId, topicIds)
        else next.delete(chapterId)
        return next
      })
    },
    []
  )

  const progressQueue = useRef<{
    workspaceSlug: string
    subjectId: string
    enqueue: ReturnType<typeof createTopicProgressQueue>
  } | null>(null)
  const handleTopicProgress = useCallback(
    (chapterId: string, topic: BaseTopic, value: boolean | number) => {
      if (
        !progressQueue.current ||
        progressQueue.current.workspaceSlug !== workspaceSlug ||
        progressQueue.current.subjectId !== subject.id
      ) {
        progressQueue.current = {
          workspaceSlug,
          subjectId: subject.id,
          enqueue: createTopicProgressQueue({
            save: (topicId, change) =>
              change.stage === "learning"
                ? updateTopicStageAction({
                    workspaceSlug,
                    topicId,
                    stage: change.stage,
                    learned: change.value,
                  })
                : setTopicProgressAction({
                    workspaceSlug,
                    topicId,
                    stage: change.stage,
                    count: change.value,
                  }),
            publish: ({ chapterId, topicId }, progress, pending) => {
              updateChapters((current) =>
                current.map((chapter) =>
                  chapter.id === chapterId
                    ? {
                        ...chapter,
                        topics: chapter.topics.map((topic) =>
                          topic.id === topicId
                            ? { ...topic, ...progress }
                            : topic
                        ),
                      }
                    : chapter
                )
              )
              setTopicPendingState(chapterId, topicId, pending)
            },
            clearPending: ({ chapterId, topicId }) => {
              setTopicPendingState(chapterId, topicId, false)
            },
            reportError: (error) => {
              toast.error(
                error instanceof Error
                  ? error.message
                  : "Could not update topic progress.",
                {
                  description:
                    "Reload to confirm the saved value if your connection was interrupted.",
                }
              )
            },
            learned: celebrateLearned,
          }),
        }
      }
      const activeStage = stageRef.current
      progressQueue.current.enqueue(
        chapterId,
        topic,
        activeStage === "learning"
          ? { stage: activeStage, value: value === true }
          : { stage: activeStage, value: Number(value) }
      )
    },
    [
      workspaceSlug,
      subject.id,
      updateChapters,
      setTopicPendingState,
      celebrateLearned,
    ]
  )

  return {
    chapterSensors,
    chapters,
    stage,
    pendingTopicsByChapter,
    setStage,
    updateTopics,
    handleChapterDragEnd,
    handleChapterUpdate,
    handleChapterDelete,
    handleTopicUpdate,
    handleTopicDelete,
    handleTopicProgress,
  }
}
