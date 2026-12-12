import type {
  ChapterWithRelations,
  SubjectWithRelations,
} from "@/types/progressapp/domain"
import type { SubjectProgressPolicy } from "./policy"
import {
  calculateChapterProgress,
  calculateSubjectProgress,
} from "@/lib/tools/exam-prep/calculations/progress"

function withChapterProgress(
  chapter: ChapterWithRelations,
  policy?: SubjectProgressPolicy
): ChapterWithRelations {
  const progress = calculateChapterProgress(chapter, policy)

  return {
    ...chapter,
    topicCount: chapter.topics.length,
    overallProgress: progress.overall,
    learningProgress: progress.learning,
    revisionProgress: progress.revision,
    practiceProgress: progress.practice,
    testProgress: progress.test,
  }
}

export function createChapterProgressSelector(policy?: SubjectProgressPolicy) {
  const results = new WeakMap<ChapterWithRelations, ChapterWithRelations>()
  return (chapter: ChapterWithRelations) => {
    const cached = results.get(chapter)
    if (cached) return cached
    const computed = withChapterProgress(chapter, policy)
    results.set(chapter, computed)
    return computed
  }
}

export function withCalculatedSubjectProgress(
  subject: SubjectWithRelations,
  calculateChapter = (chapter: ChapterWithRelations) =>
    withChapterProgress(chapter, subject.progressPolicy)
): SubjectWithRelations {
  const chapters = subject.chapters.map(calculateChapter)
  const topicCount = chapters.reduce(
    (total, chapter) => total + chapter.topics.length,
    0
  )
  const subjectWithChapters = {
    ...subject,
    chapters,
    chapterCount: chapters.length,
    topicCount,
  }
  const progress = calculateSubjectProgress(subjectWithChapters)

  return {
    ...subjectWithChapters,
    overallProgress: progress.overall,
    learningProgress: progress.learning,
    revisionProgress: progress.revision,
    practiceProgress: progress.practice,
    testProgress: progress.test,
    foundationLevel: progress.foundationLevel,
    expectedMarks: progress.expectedMarks,
  }
}
