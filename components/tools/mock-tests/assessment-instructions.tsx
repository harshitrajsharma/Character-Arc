"use client"

import type { getAssessmentEntry } from "@/lib/tools/mock-tests/assessment-entry"
import { AssessmentInstructionContent } from "./editor/assessment-instruction-content"

export type AssessmentEntryPaper = NonNullable<
  Awaited<ReturnType<typeof getAssessmentEntry>>
>

export function AssessmentInstructions({
  paper,
}: {
  paper: Omit<AssessmentEntryPaper, "title" | "candidateName">
}) {
  const sectionInstructions = paper.sections.filter((section) =>
    section.description?.trim()
  )
  const facts = [
    [
      "Duration",
      paper.durationMinutes ? `${paper.durationMinutes} min` : "Untimed",
    ],
    ["Questions", paper.totalQuestions],
    [
      "Negative marking",
      paper.hasNegativeMarking ? "Applies to some questions" : "None",
    ],
    ["Calculator", paper.calculatorAllowed ? "Available" : "Unavailable"],
  ]

  return (
    <div className="space-y-5">
      <dl className="grid grid-cols-2 gap-px border border-border bg-border sm:grid-cols-4">
        {facts.map(([label, value]) => (
          <div key={label} className="bg-muted px-3 py-2">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-1 text-sm font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {paper.instructionsText && (
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Paper instructions</h3>
          <AssessmentInstructionContent
            content={paper.instructionsText}
            className="text-sm leading-relaxed select-text"
          />
        </section>
      )}
      {sectionInstructions.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Section instructions</h3>
          <dl className="space-y-2 text-sm">
            {sectionInstructions.map((section) => (
              <div key={section.key}>
                <dt className="font-medium">{section.title}</dt>
                <dd className="whitespace-pre-wrap text-muted-foreground">
                  {section.description}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      <section className="space-y-2">
        <h3 className="text-sm font-semibold">During the assessment</h3>
        <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-muted-foreground">
          {paper.durationMinutes !== null && (
            <li>
              The timer keeps running if you leave the room. Your saved answers
              are submitted when time runs out.
            </li>
          )}
          <li>
            Use <strong>Save &amp; Next</strong> to save your response and move
            to the next question. Select any question number to jump to it.
          </li>
          <li>
            Use <strong>Mark for Review &amp; Next</strong> to flag a question.
            Saved answers marked for review still count toward your score.
          </li>
          <li>
            Use <strong>Clear Response</strong> to remove an answer. Check each
            question for its marks and any penalty.
          </li>
          <li>
            Use <strong>Submit Assessment</strong> at the bottom of the question
            panel to review and confirm your final submission.
          </li>
          {paper.shuffleQuestions !== false && (
            <li>
              Questions within each section are scrambled for this attempt.
              Section order stays the same.
            </li>
          )}
        </ul>
      </section>
      <details className="text-sm">
        <summary className="cursor-pointer font-semibold">
          Keyboard shortcuts
        </summary>
        <dl className="mt-2 grid grid-cols-2 gap-2 text-muted-foreground sm:grid-cols-3">
          {[
            ["Alt + S", "Save & Next"],
            ["Alt + M", "Mark for Review & Next"],
            ["Alt + C", "Clear Response"],
            ["Alt + P", "Previous question"],
            ["1–4", "Select options A–D"],
          ].map(([shortcut, action]) => (
            <div key={shortcut}>
              <dt>
                <kbd className="font-mono text-foreground">{shortcut}</kbd>
              </dt>
              <dd>{action}</dd>
            </div>
          ))}
        </dl>
      </details>
    </div>
  )
}
