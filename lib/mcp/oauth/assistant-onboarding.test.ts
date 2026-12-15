// @ts-expect-error Bun supplies this module at test runtime.
import { describe, expect, test } from "bun:test"
import {
  buildAssistantConnectionPrompt,
  getAssistantLaunchDescriptors,
  resolveCanonicalMcpEndpoint,
} from "./assistant-onboarding"

describe("AI assistant onboarding prompt and launch URL generation", () => {
  test("derives canonical MCP endpoints from deployment origins without hardcoding domains or leaking params", () => {
    expect(
      resolveCanonicalMcpEndpoint("https://preview.example.com/api/mcp?foo=bar#x")
    ).toBe("https://preview.example.com/api/mcp")
    expect(resolveCanonicalMcpEndpoint("https://127.0.0.1:55497/custom")).toBe(
      "https://127.0.0.1:55497/api/mcp"
    )
    expect(resolveCanonicalMcpEndpoint("")).toBe("/api/mcp")
    expect(resolveCanonicalMcpEndpoint("javascript:alert(1)")).toBe("/api/mcp")
  })

  test("builds assistant-specific and universal MCP prompts without leaking user, workspace, or secret fields", () => {
    const endpoint = "https://study.custom.test/api/mcp"

    for (const variant of [
      "universal",
      "chatgpt",
      "claude",
      "gemini",
    ] as const) {
      const prompt = buildAssistantConnectionPrompt(variant, endpoint)
      expect(prompt).toContain(`MCP Server: ${endpoint}`)
      expect(prompt).toContain("Transport: Streamable HTTP")
      expect(prompt).toContain("Authentication: OAuth 2.1")
      expect(prompt).toContain("verify the integration using a read-only operation")
      expect(prompt).toContain("Do not ask for API keys or passwords.")
      expect(prompt).not.toContain("authorization_id")
      expect(prompt).not.toContain("mcp_sec_")
      expect(prompt).not.toContain("workspaceId")
      expect(prompt).not.toContain("@")
    }

    expect(buildAssistantConnectionPrompt("chatgpt", endpoint)).toContain(
      "to ChatGPT using MCP"
    )
    expect(buildAssistantConnectionPrompt("claude", endpoint)).toContain(
      "to Claude using MCP"
    )
    expect(buildAssistantConnectionPrompt("gemini", endpoint)).toContain(
      "to Gemini using MCP"
    )
  })

  test("generates URL-prefill links for ChatGPT and Claude and clean clipboard handoff for Gemini", () => {
    const endpoint = "https://deployment.example.edu/api/mcp"
    const assistants = getAssistantLaunchDescriptors(endpoint)
    expect(assistants.map((a) => a.id)).toEqual([
      "chatgpt",
      "claude",
      "gemini",
    ])

    const chatgpt = assistants[0]!
    expect(chatgpt.launchMethod).toBe("url-prefill")
    const chatgptUrl = new URL(chatgpt.launchUrl)
    expect(chatgptUrl.origin).toBe("https://chatgpt.com")
    expect(chatgptUrl.pathname).toBe("/")
    expect(chatgptUrl.searchParams.get("q")).toBe(chatgpt.prompt)

    const claude = assistants[1]!
    expect(claude.launchMethod).toBe("url-prefill")
    const claudeUrl = new URL(claude.launchUrl)
    expect(claudeUrl.origin).toBe("https://claude.ai")
    expect(claudeUrl.pathname).toBe("/new")
    expect(claudeUrl.searchParams.get("q")).toBe(claude.prompt)

    const gemini = assistants[2]!
    expect(gemini.launchMethod).toBe("clipboard-handoff")
    expect(gemini.launchUrl).toBe("https://gemini.google.com/app")
    expect(new URL(gemini.launchUrl).search).toBe("")
  })
})
