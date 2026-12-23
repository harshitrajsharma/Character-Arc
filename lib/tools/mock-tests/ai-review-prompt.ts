export type AttemptReviewPromptInput = {
  attemptId: string
  assessmentId: string
  assessmentTitle: string
  takeNumber?: number | null
}

/**
 * Builds a single-call Character Arc MCP review prompt pre-filled with exact
 * attempt and assessment identifiers so AI assistants skip list/discovery calls.
 */
export function buildAttemptReviewPrompt(
  input: AttemptReviewPromptInput
): string {
  const attemptLabel =
    typeof input.takeNumber === "number" &&
    Number.isInteger(input.takeNumber) &&
    input.takeNumber > 0
      ? `Take #${input.takeNumber}`
      : "attempt"

  return [
    `Use Character Arc MCP (\`mock_attempt_query\` with \`view: "analysis"\` and \`attemptId: "${input.attemptId}"\`) to review my ${attemptLabel} on "${input.assessmentTitle}" (Assessment ID: \`${input.assessmentId}\`).`,
    "Break down why I got my wrong and skipped questions wrong, calculate marks lost to negative marking, highlight weak topics, and give me a focused revision plan.",
  ].join("\n")
}

export function buildAttemptReviewLinks(prompt: string) {
  const encoded = encodeURIComponent(prompt)
  return {
    claude: `https://claude.ai/new?q=${encoded}`,
    chatgpt: `https://chatgpt.com/?q=${encoded}`,
    gemini: "https://gemini.google.com/app",
  } as const
}
