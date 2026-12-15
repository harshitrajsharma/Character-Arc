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

export function getAssistantLaunchDescriptors(
  mcpEndpoint: string
): AssistantLaunchDescriptor[] {
  const canonicalEndpoint = resolveCanonicalMcpEndpoint(mcpEndpoint)
  const chatgptPrompt = buildAssistantConnectionPrompt(
    "chatgpt",
    canonicalEndpoint
  )
  const claudePrompt = buildAssistantConnectionPrompt(
    "claude",
    canonicalEndpoint
  )
  const geminiPrompt = buildAssistantConnectionPrompt(
    "gemini",
    canonicalEndpoint
  )

  return [
    {
      id: "chatgpt",
      name: "ChatGPT",
      tagline: "Opens chat with setup prompt",
      logoPath: "/brand/assistants/chatgpt.svg",
      logoClassName: "dark:invert",
      launchMethod: "url-prefill",
      prompt: chatgptPrompt,
      launchUrl: `https://chatgpt.com/?q=${encodeURIComponent(chatgptPrompt)}`,
      launchHint:
        "ChatGPT opens with the prompt pre-filled. Review and press Send to begin.",
      docsUrl: "https://developers.openai.com/apps-sdk/deploy/connect-chatgpt",
    },
    {
      id: "claude",
      name: "Claude",
      tagline: "Opens chat with setup prompt",
      logoPath: "/brand/assistants/claude.svg",
      launchMethod: "url-prefill",
      prompt: claudePrompt,
      launchUrl: `https://claude.ai/new?q=${encodeURIComponent(claudePrompt)}`,
      launchHint:
        "Claude opens with the prompt pre-filled. Review and press Send to begin.",
      docsUrl:
        "https://support.claude.com/en/articles/11175166-getting-started-with-custom-connectors-using-remote-mcp",
    },
    {
      id: "gemini",
      name: "Gemini",
      tagline: "Copies prompt & opens Gemini",
      logoPath: "/brand/assistants/gemini.svg",
      launchMethod: "clipboard-handoff",
      prompt: geminiPrompt,
      launchUrl: "https://gemini.google.com/app",
      launchHint:
        "Gemini ignores URL-prefilled prompts, so your prompt is copied to the clipboard—paste it in the chat box and send.",
      docsUrl: "https://geminicli.com/docs/tools/mcp-server/",
    },
  ]
}
