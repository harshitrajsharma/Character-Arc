export type AssistantId = "chatgpt" | "claude" | "gemini"

export type PromptVariant = AssistantId | "universal"

export type AssistantLaunchDescriptor = {
  id: AssistantId
  name: string
  tagline: string
  logoPath: string
  logoClassName?: string
  launchMethod: "url-prefill" | "clipboard-handoff"
  prompt: string
  launchUrl: string
  launchHint: string
  docsUrl: string
}

/**
 * Normalizes a deployment-derived MCP endpoint so external prompt URLs never
 * leak query strings, fragments, credentials, or unsafe non-HTTP(S) schemes.
 */
export function resolveCanonicalMcpEndpoint(candidate: string): string {
  const trimmed = candidate.trim()
  if (!trimmed) return "/api/mcp"
  try {
    const url = new URL(trimmed)
    if (url.protocol !== "https:" && url.protocol !== "http:") {
      return "/api/mcp"
    }
    return `${url.origin}/api/mcp`
  } catch {
    return trimmed
  }
}

/**
 * Builds the Character Arc MCP onboarding prompt for a specific assistant or
 * generic agent without embedding user identities, workspace IDs, or secrets.
 */
export function buildAssistantConnectionPrompt(
  variant: PromptVariant,
  mcpEndpoint: string
): string {
  const endpoint = resolveCanonicalMcpEndpoint(mcpEndpoint)

  const assistantIntro: Record<PromptVariant, string> = {
    universal:
      "Help me connect my Character Arc learning workspace to this AI assistant using MCP.",
    chatgpt:
      "Help me connect my Character Arc learning workspace to ChatGPT using MCP.",
    claude:
      "Help me connect my Character Arc learning workspace to Claude using MCP.",
    gemini:
      "Help me connect my Character Arc learning workspace to Gemini using MCP.",
  }

  const alternativeNote =
    variant === "gemini"
      ? "If this Gemini web interface does not support custom remote OAuth MCP connections directly, explain the available alternatives (such as connecting via Gemini CLI with OAuth 2.1 or copying my workspace access summary)."
      : "If this interface does not support custom MCP connections, explain the available alternatives."

  return [
    assistantIntro[variant],
    `MCP Server: ${endpoint}`,
    "Transport: Streamable HTTP",
    "Authentication: OAuth 2.1",
    "If you can configure MCP connections directly, initiate the connection and open the Character Arc authorization page so I can approve workspace access.",
    "Otherwise, guide me step by step through the supported setup process.",
    alternativeNote,
    "After connecting, verify the integration using a read-only operation.",
    "Do not ask for API keys or passwords.",
  ].join("\n")
}

export type AssistantPromptLaunchDescriptor = {
  id: AssistantId
  name: string
  logoPath: string
  logoClassName?: string
  launchMethod: "url-prefill" | "clipboard-handoff"
  prompt: string
  launchUrl: string
  launchHint: string
  docsUrl: string
}

const ASSISTANT_LAUNCH_META: Record<
  AssistantId,
  Omit<AssistantPromptLaunchDescriptor, "id" | "prompt" | "launchUrl"> & {
    tagline: string
  }
> = {
  chatgpt: {
    name: "ChatGPT",
    tagline: "Opens chat with setup prompt",
    logoPath: "/brand/assistants/chatgpt.svg",
    logoClassName: "dark:invert",
    launchMethod: "url-prefill",
    launchHint:
      "ChatGPT opens with the prompt pre-filled. Review and press Send to begin.",
    docsUrl: "https://developers.openai.com/apps-sdk/deploy/connect-chatgpt",
  },
  claude: {
    name: "Claude",
    tagline: "Opens chat with setup prompt",
    logoPath: "/brand/assistants/claude.svg",
    launchMethod: "url-prefill",
    launchHint:
      "Claude opens with the prompt pre-filled. Review and press Send to begin.",
    docsUrl:
      "https://support.claude.com/en/articles/11175166-getting-started-with-custom-connectors-using-remote-mcp",
  },
  gemini: {
    name: "Gemini",
    tagline: "Copies prompt & opens Gemini",
    logoPath: "/brand/assistants/gemini.svg",
    launchMethod: "clipboard-handoff",
    launchHint:
      "Gemini ignores URL-prefilled prompts, so your prompt is copied to the clipboard—paste it in the chat box and send.",
    docsUrl: "https://geminicli.com/docs/tools/mcp-server/",
  },
}

const ASSISTANT_ORDER: readonly AssistantId[] = ["chatgpt", "claude", "gemini"]

/**
 * Builds the canonical launch URL for a supported AI assistant given a prompt.
 */
export function buildAssistantLaunchUrl(
  assistantId: AssistantId,
  prompt: string
): string {
  switch (assistantId) {
    case "chatgpt":
      return `https://chatgpt.com/?q=${encodeURIComponent(prompt)}`
    case "claude":
      return `https://claude.ai/new?q=${encodeURIComponent(prompt)}`
    case "gemini":
      return "https://gemini.google.com/app"
  }
}

/**
 * Builds prefilled/clipboard handoff launch descriptors for any dynamic prompt.
 */
export function getAssistantPromptLaunchDescriptors(
  prompt: string
): AssistantPromptLaunchDescriptor[] {
  return ASSISTANT_ORDER.map((id) => {
    const meta = ASSISTANT_LAUNCH_META[id]
    return {
      id,
      name: meta.name,
      logoPath: meta.logoPath,
      ...(meta.logoClassName ? { logoClassName: meta.logoClassName } : {}),
      launchMethod: meta.launchMethod,
      prompt,
      launchUrl: buildAssistantLaunchUrl(id, prompt),
      launchHint: meta.launchHint,
      docsUrl: meta.docsUrl,
    }
  })
}

export function getAssistantLaunchDescriptors(
  mcpEndpoint: string
): AssistantLaunchDescriptor[] {
  const canonicalEndpoint = resolveCanonicalMcpEndpoint(mcpEndpoint)
  return ASSISTANT_ORDER.map((id) => {
    const meta = ASSISTANT_LAUNCH_META[id]
    const prompt = buildAssistantConnectionPrompt(id, canonicalEndpoint)
    return {
      id,
      name: meta.name,
      tagline: meta.tagline,
      logoPath: meta.logoPath,
      ...(meta.logoClassName ? { logoClassName: meta.logoClassName } : {}),
      launchMethod: meta.launchMethod,
      prompt,
      launchUrl: buildAssistantLaunchUrl(id, prompt),
      launchHint: meta.launchHint,
      docsUrl: meta.docsUrl,
    }
  })
}

export type StarterWorkflowId =
  | "exam-setup"
  | "generate-publish-mock"
  | "analyze-last-attempt"
  | "log-external-test"

export type StarterWorkflowDescriptor = {
  id: StarterWorkflowId
  title: string
  summary: string
  permissionHint: string
  prompt: string
}

/**
 * Returns the candidate starter workflow prompts surfaced in Settings -> AI Connections
 * so newly connected OAuth or CLI agents can immediately run the full learning loop
 * without embedding any workspace IDs, user identities, or credentials.
 */
export function getStarterWorkflowPrompts(): StarterWorkflowDescriptor[] {
  return [
    {
      id: "exam-setup",
      title: "Set up my exam & syllabus",
      summary:
        "Create an exam, attach subjects, and organize chapters and topics cleanly.",
      permissionHint: "Syllabus write access",
      prompt: [
        "Help me set up my target exam and syllabus in Character Arc.",
        "1. First inspect my existing workspace exam context so we avoid duplicates, then confirm any missing exam name, target exam date, or subjects with me.",
        "2. Create the exam, add or attach my subjects, and organize each subject's chapters and topics cleanly.",
        "3. Summarize the created exam, subjects, chapters, and topic count when finished.",
      ].join("\n"),
    },
    {
      id: "generate-publish-mock",
      title: "Generate & publish a timed mock test",
      summary:
        "Author questions from weak topics, validate readiness, private-publish, and return the CBT start link.",
      permissionHint: "Authoring & private publish access",
      prompt: [
        "Help me create and publish a timed practice mock test from my weak topics in Character Arc.",
        "1. Read my exam context and weak topics to pick the highest-priority syllabus topics.",
        "2. Author clean, well-explained questions, compose them into a draft paper with timing and marking rules, and validate paper readiness.",
        "3. Publish the test privately with private-practice access and return the direct Character Arc CBT start link so I can launch it right away.",
      ].join("\n"),
    },
    {
      id: "analyze-last-attempt",
      title: "Analyze my last mock test",
      summary:
        "Read released attempt analysis, diagnose weak topics, and update revision priorities.",
      permissionHint: "Results read & progress access",
      prompt: [
        "Help me analyze my most recent mock test attempt in Character Arc.",
        "1. List my latest attempts, read the released analysis for the newest evaluated attempt, and inspect my weak-topic breakdown.",
        "2. Summarize accuracy, pacing, and highest-leverage gaps without guessing any unreleased or locked details.",
        "3. Update my syllabus revision/learning priorities on the real topic IDs we identified.",
      ].join("\n"),
    },
    {
      id: "log-external-test",
      title: "Log an external test score & plan next week",
      summary:
        "Record an offline or coaching test score and get next-week subject recommendations.",
      permissionHint: "Test records & recommendations access",
      prompt: [
        "Help me log an external test score and plan next week in Character Arc.",
        "1. List my exams and subjects, then confirm the test title/date, subject, score out of max marks, and chapters covered with me.",
        "2. Save the manual test record under the matching exam, subject, and chapters.",
        "3. Fetch my subject recommendations and turn them into a focused study plan for the next 7 days.",
      ].join("\n"),
    },
  ]
}
