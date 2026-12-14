"use client"

import { useMemo, useState } from "react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { FileTextIcon, ArrowRightIcon, XIcon } from "lucide-react"
import { AssessmentSectionTabs } from "@/components/tools/mock-tests/assessment-section-tabs"
import { RichContent } from "@/components/tools/mock-tests/editor/rich-content"
import { questionKindLabel } from "@/lib/tools/mock-tests/kind-labels"
import type {
  PlayerAttempt,
  SectionDefinition,
} from "@/lib/tools/definitions/mock-tests/repository"

function matchesSection(
  qSection: string | null | undefined,
  sec: SectionDefinition
): boolean {
  if (!qSection) return false
  const trimmed = qSection.trim()
  return trimmed === sec.key || trimmed === sec.title
}

function findQuestionSection(
  qSection: string | null | undefined,
  sectionsList: SectionDefinition[]
): SectionDefinition | undefined {
  if (!qSection) return undefined
  const trimmed = qSection.trim()
  return sectionsList.find((s) => s.key === trimmed || s.title === trimmed)
}

interface QuestionPaperDialogProps {
  isOpen: boolean
  onClose: () => void
  attempt: PlayerAttempt
  onSelectQuestion: (index: number) => void
}

export function QuestionPaperDialog({
  isOpen,
  onClose,
  attempt,
  onSelectQuestion,
}: QuestionPaperDialogProps) {
  const [selectedSection, setSelectedSection] = useState("ALL")

  // Extract sections using attempt.sections with fallback to unique question sections
  const sections: SectionDefinition[] = useMemo(() => {
    if (attempt.sections && attempt.sections.length > 0) {
      return attempt.sections
    }
    const uniqueKeys: string[] = []
    const seen = new Set<string>()
    for (const q of attempt.questions) {
      if (q.section && q.section.trim().length > 0) {
        const trimmed = q.section.trim()
        if (!seen.has(trimmed)) {
          seen.add(trimmed)
          uniqueKeys.push(trimmed)
        }
      }
    }
    if (uniqueKeys.length > 0) {
      return uniqueKeys.map((s) => ({ key: s, title: s }))
    }
    return []
  }, [attempt.sections, attempt.questions])

  // Questions paired with their original absolute index (0..N-1)
  const questionsWithIndex = useMemo(() => {
    return attempt.questions.map((q, originalIdx) => ({
      q,
      originalIdx,
    }))
  }, [attempt.questions])

  const displayedQuestions = useMemo(() => {
    if (selectedSection === "ALL") return questionsWithIndex
    const sec = sections.find((s) => s.key === selectedSection)
    if (!sec) return questionsWithIndex
    return questionsWithIndex.filter((item) =>
      matchesSection(item.q.section, sec)
    )
  }, [questionsWithIndex, sections, selectedSection])

  const scrollToQuestion = (originalIdx: number) => {
    const el = document.getElementById(`cbt-qp-question-${originalIdx}`)
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" })
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        showCloseButton={false}
        data-cbt-theme="light"
        data-theme="light"
        className="flex h-[90dvh] w-[96vw] max-w-[96vw] flex-col gap-0 overflow-hidden rounded-none border border-border bg-popover p-0 font-sans text-foreground shadow-xl ring-0 [--overlay-panel-max-height:90dvh] focus:outline-none sm:max-w-5xl lg:max-w-6xl xl:max-w-7xl"
      >
        {/* Pinned Header */}
        <div className="flex shrink-0 flex-row items-center justify-between gap-4 border-b border-slate-300 bg-[#f1f5f9] px-5 py-3 pr-5">
          <div className="min-w-0 flex-1 space-y-0.5">
            <DialogTitle className="flex items-center gap-2 truncate text-sm font-bold tracking-wider text-slate-900 uppercase">
              <span className="flex size-6 shrink-0 items-center justify-center border border-blue-200 bg-blue-50 text-blue-700">
                <FileTextIcon className="size-3.5" />
              </span>
              <span className="truncate">Question Paper Preview</span>
            </DialogTitle>
            <DialogDescription className="text-sm wrap-anywhere text-slate-700">
              {attempt.assessmentTitle} · {attempt.questions.length} questions
            </DialogDescription>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            <div className="border border-slate-300 bg-white px-2.5 py-1 font-mono text-xs font-bold text-blue-700">
              {attempt.durationMinutes
                ? `${attempt.durationMinutes} MINS`
                : "UNTIMED"}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={onClose}
              className="h-7 gap-1 rounded-none border border-slate-300 bg-white px-2.5 text-xs text-slate-700 shadow-none hover:bg-slate-100 hover:text-slate-900"
            >
              <XIcon className="size-3.5" />
              Close
            </Button>
          </div>
        </div>

        {/* Section Filter & Quick Jump Bar */}
        <div className="shrink-0 space-y-2 border-b border-slate-200 bg-[#f8fafc] px-5 py-2.5">
          <AssessmentSectionTabs
            sections={sections.map((section) => ({
              ...section,
              count: attempt.questions.filter((question) =>
                matchesSection(question.section, section)
              ).length,
            }))}
            activeSection={selectedSection}
            questionCount={attempt.questions.length}
            showAll
            onSelect={setSelectedSection}
          />

          <nav
            aria-label="Jump to question in paper"
            className="cbt-scrollbar-light flex max-h-16 flex-wrap items-center gap-1 overflow-y-auto"
          >
            <span className="mr-1 text-xs font-medium text-slate-700">
              Jump to
            </span>
            {displayedQuestions.map(({ originalIdx }) => (
              <button
                key={originalIdx}
                type="button"
                onClick={() => scrollToQuestion(originalIdx)}
                className="flex size-6 shrink-0 items-center justify-center border border-slate-300 bg-white text-[11px] font-bold text-slate-700 transition-colors hover:border-blue-600 hover:bg-blue-600 hover:text-white"
                title={`Scroll to Question ${originalIdx + 1}`}
              >
                {originalIdx + 1}
              </button>
            ))}
          </nav>
        </div>

        {/* Scrollable Questions Booklet (min-h-0 allows flex child to shrink and scroll properly) */}
        <div className="cbt-scrollbar-light min-h-0 flex-1 space-y-6 overflow-y-auto bg-[#f1f5f9] p-5 sm:p-6">
          {displayedQuestions.map(({ q, originalIdx }, idx) => {
            const currentSec = findQuestionSection(q.section, sections)
            const prevQ = idx > 0 ? displayedQuestions[idx - 1].q : null
            const prevSec = prevQ
              ? findQuestionSection(prevQ.section, sections)
              : null
            const isFirstOfSection =
              idx === 0 || currentSec?.key !== prevSec?.key

            return (
              <div key={q.id} className="space-y-4">
                {isFirstOfSection &&
                  currentSec &&
                  selectedSection === "ALL" &&
                  sections.length > 1 && (
                    <div className="bg-sky-700 px-4 py-2 text-xs font-bold tracking-wider wrap-anywhere text-white uppercase">
                      {currentSec.title}
                    </div>
                  )}

                <div
                  id={`cbt-qp-question-${originalIdx}`}
                  className="border border-slate-300 bg-white shadow-sm transition-colors"
                >
                  {/* Question metadata header bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-[#f8fafc] px-4 py-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="border border-slate-300 bg-white px-2.5 py-0.5 font-sans text-xs font-bold text-slate-900">
                        Question {originalIdx + 1} of {attempt.questions.length}
                      </span>
                      <span className="border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                        {questionKindLabel(q.kind)}
                      </span>
                      {!currentSec && q.section ? (
                        <span className="border border-slate-200 bg-white px-2 py-0.5 text-xs wrap-anywhere text-slate-700">
                          Section: {q.section}
                        </span>
                      ) : null}
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="font-mono text-xs">
                        <span className="font-bold text-emerald-700">
                          +{q.marks.toFixed(2)} Marks
                        </span>
                        {q.negativeMarks < 0 ? (
                          <span className="ml-2 font-bold text-red-700">
                            {q.negativeMarks.toFixed(2)} Neg
                          </span>
                        ) : null}
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={() => {
                          onSelectQuestion(originalIdx)
                          onClose()
                        }}
                        className="h-7 gap-1.5 rounded-none border border-blue-600 bg-white px-3 text-xs font-semibold text-blue-700 shadow-none hover:bg-blue-50"
                      >
                        Jump to Question
                        <ArrowRightIcon className="size-3" />
                      </Button>
                    </div>
                  </div>

                  {/* Question stem body */}
                  <div className="space-y-4 p-4 sm:p-5">
                    <RichContent
                      html={q.stem}
                      className="cbt-scrollbar-light overflow-x-auto text-base leading-relaxed wrap-anywhere"
                    />

                    {/* Options list if choice type */}
                    {q.options && q.options.length > 0 ? (
                      <div className="grid grid-cols-1 gap-3 pt-2 md:grid-cols-2">
                        {q.options.map((opt) => (
                          <div
                            key={opt.key}
                            className="flex min-w-0 items-start gap-3 border border-slate-200 bg-[#f8fafc] p-3 text-sm sm:text-base"
                          >
                            <span className="flex size-6 shrink-0 items-center justify-center border border-slate-300 bg-white font-sans text-xs font-bold text-blue-700">
                              {opt.key}
                            </span>
                            <RichContent
                              html={opt.content}
                              className="cbt-scrollbar-light min-w-0 flex-1 overflow-x-auto leading-relaxed wrap-anywhere"
                            />
                          </div>
                        ))}
                      </div>
                    ) : null}

                    {/* Numerical / Text Answer Type indicator */}
                    {q.kind === "NUMERIC" || q.kind === "SHORT_ANSWER" ? (
                      <div className="flex items-center gap-2 border border-dashed border-slate-300 bg-slate-50 p-3 text-xs text-slate-600">
                        <span className="font-mono font-bold text-blue-700">
                          {q.kind === "NUMERIC" ? "NAT:" : "TEXT:"}
                        </span>
                        <span>
                          {q.kind === "NUMERIC"
                            ? "Candidate enters numerical response using the virtual numeric keypad during test attempt."
                            : "Candidate enters subjective/short text response in the input field."}
                        </span>
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        {/* Pinned Footer */}
        <div className="flex shrink-0 items-center justify-between border-t border-slate-300 bg-[#f8fafc] px-5 py-3">
          <div className="text-xs text-slate-500">
            Showing{" "}
            <strong className="text-slate-900">
              {displayedQuestions.length}
            </strong>{" "}
            of{" "}
            <strong className="text-slate-900">
              {attempt.questions.length}
            </strong>{" "}
            questions
          </div>
          <Button
            type="button"
            onClick={onClose}
            className="h-8 rounded-none border border-blue-600 bg-blue-600 px-5 text-xs font-bold text-white shadow-none hover:bg-blue-700"
          >
            Close Question Paper
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
