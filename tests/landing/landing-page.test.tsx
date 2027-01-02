// @ts-expect-error Bun supplies this module in test runs.
import { describe, expect, mock, test } from "bun:test"
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { renderToStaticMarkup } from "react-dom/server"

mock.module("server-only", () => ({}))

const { ASK_AI_LINKS, ASK_AI_PROMPT } = await import(
  "@/components/landing/landing-ask-ai"
)
const { LANDING_SCREENSHOTS } = await import(
  "@/components/landing/landing-feature-walkthrough"
)
const { LandingPage } = await import("@/components/landing/landing-page")
const { metadata } = await import("@/app/page")

const escapeHtml = (value: string) => value.replace(/&/g, "&amp;")

describe("redesigned public landing page", () => {
  test("metadata reflects AI-first Indian CBT positioning", () => {
    expect(metadata.title).toEqual({
      absolute: "Character Arc — AI-First Exam Prep & CBT Mock Tests",
    })
    expect(metadata.description).toContain("TCS iON")
    expect(metadata.description).toContain("Question Bank")
    expect(metadata.description).toContain("Practice Room")
    expect(metadata.description).toContain("Attempt Mastery Matrix")
    expect(metadata.description).toContain("no API keys")
  })

  test("renders unified hero with inline Ask your AI card, screenshots, 3-step workflow, and footer links", () => {
    const html = renderToStaticMarkup(<LandingPage />)

    // Hero copy & CTAs
    expect(html).toContain("Built for Indian competitive &amp; ")
    expect(html).toContain("CBT exams")
    expect(html).toContain("No API keys")
    expect(html).toContain("track a whole exam")
    expect(html).toContain("inside endless AI chats.")
    expect(html).toContain("Chat with ChatGPT, Claude, or Gemini")
    expect(html).toContain("Start free")
    expect(html).toContain("See features")
    expect(html).toContain('href="/signup"')
    expect(html).toContain('href="#product"')

    // No coming-soon demo placeholder
    expect(html).not.toContain("coming soon")

    // Inline #ask-ai card inside hero with URL-encoded llms.txt prompt links
    const encoded = encodeURIComponent(ASK_AI_PROMPT)
    expect(ASK_AI_PROMPT).toContain("https://www.characterarc.xyz/llms.txt")
    expect(ASK_AI_LINKS.chatgpt).toBe(`https://chatgpt.com/?q=${encoded}`)
    expect(ASK_AI_LINKS.claude).toBe(`https://claude.ai/new?q=${encoded}`)
    expect(ASK_AI_LINKS.perplexity).toBe(
      `https://www.perplexity.ai/search?q=${encoded}`
    )
    expect(html).toContain('id="ask-ai"')
    expect(html).toContain("Not sure how it fits your exam?")
    expect(html).toContain(`href="${ASK_AI_LINKS.chatgpt}"`)
    expect(html).toContain(`href="${ASK_AI_LINKS.claude}"`)
    expect(html).toContain(`href="${ASK_AI_LINKS.perplexity}"`)
    expect(html).toContain("Gemini")
    expect(html).toContain('aria-label="Preview Character Arc screens"')
    expect(html).toContain("Home &amp; Timeline")
    expect(html).toContain("Mastery Matrix")
    expect(html).toContain("Copy prompt")

    // Public llms.txt & skill links
    expect(html).toContain('href="/llms.txt"')
    expect(html).toContain('href="/skills/exam-prep-coach.md"')
    expect(html).toContain('href="/skills/mock-test-builder.md"')

    // Real-screenshot walkthrough with full Learn → Revise → Practice → Test loop & Attempt Mastery Matrix
    expect(html).toContain('id="product"')
    expect(html).toContain("Learn → Revise → Practice → Test")
    expect(html).toContain("Multi-exam shared subjects")
    expect(html).toContain("1 reusable Question Bank")
    expect(html).toContain("shared subjects synced automatically")
    expect(html).toContain("Study Timeline heatmap")
    expect(html).toContain("Question Bank")
    expect(html).toContain("Practice Room")
    expect(html).toContain("Attempt Mastery Matrix")
    expect(html).toContain("Persistent gap")
    expect(html).toContain('href="#step-01"')
    expect(html).toContain('href="#step-06"')
    expect(html).toContain('id="step-01"')
    expect(html).toContain('id="step-06"')
    expect(LANDING_SCREENSHOTS).toHaveLength(6)
    for (const shot of LANDING_SCREENSHOTS) {
      expect(html).toContain(escapeHtml(shot.title))
      const darkDiskPath = join(
        process.cwd(),
        "public",
        shot.darkSrc.replace(/^\//, "")
      )
      expect(existsSync(darkDiskPath)).toBe(true)
      expect(statSync(darkDiskPath).size).toBeGreaterThan(0)
      expect(html).toContain(`src="${shot.darkSrc}"`)
      if (shot.lightSrc) {
        const lightDiskPath = join(
          process.cwd(),
          "public",
          shot.lightSrc.replace(/^\//, "")
        )
        expect(existsSync(lightDiskPath)).toBe(true)
        expect(statSync(lightDiskPath).size).toBeGreaterThan(0)
        expect(html).toContain(`src="${shot.lightSrc}"`)
      }
    }
    expect(html).toContain("dark:hidden")
    expect(html).toContain("dark:block")

    // 3-step flow & nav section IDs
    expect(html).toContain('id="workflow"')
    expect(html).toContain("Create your free workspace")
    expect(html).toContain("Connect your AI app once")
    expect(html).toContain("Chat to plan, open to practice &amp; test")
    expect(html).toContain("Shared subjects synced")
    expect(html).toContain("characterarc.xyz/api/mcp")
    expect(html).toContain("Syllabus &amp; streak updated")
    expect(html).toContain("15Q Practice drill ready")

    // No broken anchor or hardcoded hex color in landing markup
    expect(html).not.toContain("#agents")
    expect(html).not.toContain("#0000ff")
  })

  test("landing components use semantic design tokens without hardcoded hex colors", () => {
    const dir = join(process.cwd(), "components", "landing")
    const files = readdirSync(dir).filter((name) => name.endsWith(".tsx"))
    for (const file of files) {
      const content = readFileSync(join(dir, file), "utf8")
      expect(content).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
      expect(content).not.toMatch(/\brgba?\(/i)
    }
  })
})
