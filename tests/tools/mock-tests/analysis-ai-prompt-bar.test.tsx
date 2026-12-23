// @ts-expect-error Bun supplies this module in test runs.
import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { renderToStaticMarkup } from "react-dom/server"

import { AnalysisAiPromptBar } from "@/components/tools/mock-tests/analysis-ai-prompt-bar"
import { AnalysisScorecard } from "@/components/tools/mock-tests/analysis-scorecard"
import {
  buildAttemptReviewLinks,
  buildAttemptReviewPrompt,
} from "@/lib/tools/mock-tests/ai-review-prompt"

const SAMPLE_ATTEMPT_ID = "11111111-1111-4111-8111-111111111111"
const SAMPLE_ASSESSMENT_ID = "22222222-2222-4222-8222-222222222222"
const SAMPLE_TITLE = "IBPS PO Prelims — Quant & Reasoning Mini Mock"

describe("attempt AI review prompt helper", () => {
  test("includes exact single-call MCP instructions and take number when provided", () => {
    const prompt = buildAttemptReviewPrompt({
      attemptId: SAMPLE_ATTEMPT_ID,
      assessmentId: SAMPLE_ASSESSMENT_ID,
      assessmentTitle: SAMPLE_TITLE,
      takeNumber: 3,
    })

    expect(prompt).toBe(
      `Use Character Arc MCP (\`mock_attempt_query\` with \`view: "analysis"\` and \`attemptId: "${SAMPLE_ATTEMPT_ID}"\`) to review my Take #3 on "${SAMPLE_TITLE}" (Assessment ID: \`${SAMPLE_ASSESSMENT_ID}\`).\nBreak down why I got my wrong and skipped questions wrong, calculate marks lost to negative marking, highlight weak topics, and give me a focused revision plan.`
    )
  })

  test("falls back to 'attempt' when takeNumber is missing or non-positive", () => {
    for (const takeNumber of [null, undefined, 0, -2, 1.5]) {
      const prompt = buildAttemptReviewPrompt({
        attemptId: SAMPLE_ATTEMPT_ID,
        assessmentId: SAMPLE_ASSESSMENT_ID,
        assessmentTitle: SAMPLE_TITLE,
        takeNumber,
      })
      expect(prompt).toContain(`to review my attempt on "${SAMPLE_TITLE}"`)
    }
  })

  test("URL-encodes the prompt for Claude and ChatGPT and uses Gemini web URL", () => {
    const prompt = buildAttemptReviewPrompt({
      attemptId: SAMPLE_ATTEMPT_ID,
      assessmentId: SAMPLE_ASSESSMENT_ID,
      assessmentTitle: SAMPLE_TITLE,
      takeNumber: 2,
    })
    const encoded = encodeURIComponent(prompt)
    const links = buildAttemptReviewLinks(prompt)

    expect(links.claude).toBe(`https://claude.ai/new?q=${encoded}`)
    expect(links.chatgpt).toBe(`https://chatgpt.com/?q=${encoded}`)
    expect(links.gemini).toBe("https://gemini.google.com/app")
    expect("perplexity" in links).toBe(false)
  })
})

describe("AnalysisAiPromptBar", () => {
  test("renders compact strip with Claude, ChatGPT, Gemini buttons (no Perplexity), pre-filled hrefs, and Copy prompt", () => {
    const prompt = buildAttemptReviewPrompt({
      attemptId: SAMPLE_ATTEMPT_ID,
      assessmentId: SAMPLE_ASSESSMENT_ID,
      assessmentTitle: SAMPLE_TITLE,
      takeNumber: 2,
    })
    const links = buildAttemptReviewLinks(prompt)
    const escapeHtmlAttr = (value: string) => value.replace(/&/g, "&amp;")

    const html = renderToStaticMarkup(
      <AnalysisAiPromptBar
        attemptId={SAMPLE_ATTEMPT_ID}
        assessmentId={SAMPLE_ASSESSMENT_ID}
        assessmentTitle={SAMPLE_TITLE}
        takeNumber={2}
      />
    )

    expect(html).toContain("Review this attempt with AI")
    expect(html).toContain(
      "Pre-filled with this attempt ID &amp; take — works with Character Arc plugin in your AI app."
    )
    expect(html).toContain("Copy prompt")

    expect(html).toContain('aria-label="Review in Claude"')
    expect(html).toContain(`href="${escapeHtmlAttr(links.claude)}"`)
    expect(html).toContain('aria-label="Review in ChatGPT"')
    expect(html).toContain(`href="${escapeHtmlAttr(links.chatgpt)}"`)
    expect(html).toContain('aria-label="Review in Gemini"')
    expect(html).not.toContain("Perplexity")
    expect(html).not.toContain("perplexity.ai")

    expect(html).toContain("min-h-10")
    expect(html).toContain("min-w-10")
    expect(html).toContain("/brand/assistants/claude.svg")
    expect(html).toContain("/brand/assistants/chatgpt.svg")
    expect(html).toContain("/brand/assistants/gemini.svg")
  })

  test("embedded variant renders as a segmented strip inside AnalysisScorecard between metrics and heatmap", () => {
    const html = renderToStaticMarkup(
      <AnalysisScorecard
        analysis={{
          status: "EVALUATED",
          score: 2.75,
          maxScore: 4,
          percentage: 68.75,
          grossMarksGained: 3,
          negativeMarksLost: 0.25,
          accuracy: 75,
          totalTimeSpentSeconds: 198,
          avgTimePerQuestionSeconds: 50,
          correctCount: 3,
          incorrectCount: 1,
          unansweredCount: 0,
          questions: [],
          recommendation: "Solid performance.",
          passingBenchmark: 40,
          distinctionBenchmark: 75,
        }}
        aiReviewBar={
          <AnalysisAiPromptBar
            attemptId={SAMPLE_ATTEMPT_ID}
            assessmentId={SAMPLE_ASSESSMENT_ID}
            assessmentTitle={SAMPLE_TITLE}
            takeNumber={2}
            variant="embedded"
          />
        }
      />
    )

    const metricsIdx = html.indexOf("Questions Attempted")
    const aiBarIdx = html.indexOf('aria-label="Review this attempt with AI"')
    const heatmapIdx = html.indexOf("Question Performance Heatmap")

    expect(metricsIdx).toBeGreaterThan(-1)
    expect(aiBarIdx).toBeGreaterThan(metricsIdx)
    expect(heatmapIdx).toBeGreaterThan(aiBarIdx)
    expect(html).toContain("border-t border-border bg-muted/20")
    expect(html).toContain("grid-cols-2 border-t border-border lg:grid-cols-4")
  })

  test("uses semantic Tailwind tokens with no hardcoded hex colors", () => {
    const source = readFileSync(
      join(
        process.cwd(),
        "components",
        "tools",
        "mock-tests",
        "analysis-ai-prompt-bar.tsx"
      ),
      "utf8"
    )
    expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    expect(source).toContain("bg-card")
    expect(source).toContain("bg-background")
    expect(source).toContain("border-border")
    expect(source).toContain("text-foreground")
    expect(source).toContain("text-muted-foreground")
    expect(source).toContain("bg-primary")
    expect(source).toContain("text-primary-foreground")
  })
})
