// @ts-expect-error Bun supplies this module in test runs.
import { describe, expect, test } from "bun:test"
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { COMPACT_MCP_WIRE_NAMES } from "@/lib/mcp/contracts"
import { examPrepSchemaErgonomicsManifest } from "@/lib/tools/definitions/exam-prep/consolidated-manifest"

const PUBLIC_DIR = join(process.cwd(), "public")
const LLMS_PATH = join(PUBLIC_DIR, "llms.txt")
const EXAM_PREP_SKILL_PATH = join(PUBLIC_DIR, "skills", "exam-prep-coach.md")
const MOCK_TEST_SKILL_PATH = join(PUBLIC_DIR, "skills", "mock-test-builder.md")

const VALID_WIRE_NAMES = new Set(Object.values(COMPACT_MCP_WIRE_NAMES))
const STUDY_QUERY_VIEWS = new Set(
  (
    examPrepSchemaErgonomicsManifest.actions.find(
      (action) => action.key === "study.query"
    )!.inputSchema.properties as { view: { enum: string[] } }
  ).view.enum
)
const STUDY_UPDATE_TARGETS = new Set(
  (
    examPrepSchemaErgonomicsManifest.actions.find(
      (action) => action.key === "study.update"
    )!.inputSchema.properties as { target: { enum: string[] } }
  ).target.enum
)

describe("public llms.txt and agent skills contract", () => {
  test("llms.txt and both skill files exist and are non-empty", () => {
    for (const filePath of [
      LLMS_PATH,
      EXAM_PREP_SKILL_PATH,
      MOCK_TEST_SKILL_PATH,
    ]) {
      expect(existsSync(filePath)).toBe(true)
      const content = readFileSync(filePath, "utf8").trim()
      expect(content.length).toBeGreaterThan(200)
    }
  })

  test("every exam_*, mock_*, and practice_* tool name matches COMPACT_MCP_WIRE_NAMES", () => {
    const allowedIdentifiers = new Set([
      ...VALID_WIRE_NAMES,
      ...STUDY_QUERY_VIEWS,
      ...STUDY_UPDATE_TARGETS,
    ])
    for (const filePath of [
      LLMS_PATH,
      EXAM_PREP_SKILL_PATH,
      MOCK_TEST_SKILL_PATH,
    ]) {
      const content = readFileSync(filePath, "utf8")
      const matches =
        content.match(/\b(?:exam|mock|practice)_[a-z0-9_]+\b/g) ?? []
      expect(matches.length).toBeGreaterThan(0)
      for (const token of matches) {
        expect(allowedIdentifiers.has(token)).toBe(true)
      }
    }

    // llms.txt indexes all 25 compact MCP wire names.
    const llmsContent = readFileSync(LLMS_PATH, "utf8")
    for (const wireName of VALID_WIRE_NAMES) {
      expect(llmsContent).toContain(`\`${wireName}\``)
    }
  })

  test("skill URLs referenced in llms.txt resolve to real files under public/skills/", () => {
    const llmsContent = readFileSync(LLMS_PATH, "utf8")
    const skillUrls = [
      ...llmsContent.matchAll(
        /https:\/\/www\.characterarc\.xyz\/skills\/([a-z0-9-]+\.md)/g
      ),
    ].map((match) => match[1]!)

    expect(skillUrls).toEqual(["exam-prep-coach.md", "mock-test-builder.md"])
    for (const filename of skillUrls) {
      expect(existsSync(join(PUBLIC_DIR, "skills", filename))).toBe(true)
    }
  })

  test("skills include valid YAML frontmatter and llms.txt states no in-app AI or BYOK", () => {
    for (const filePath of [EXAM_PREP_SKILL_PATH, MOCK_TEST_SKILL_PATH]) {
      const content = readFileSync(filePath, "utf8")
      expect(content).toMatch(/^---\r?\nname: [a-z0-9-]+\r?\ndescription: .+\r?\n---/)
    }
    const llmsContent = readFileSync(LLMS_PATH, "utf8")
    expect(llmsContent).toContain("https://www.characterarc.xyz/api/mcp")
    expect(llmsContent).toContain("no built-in paid AI paywall")
    expect(llmsContent).toContain("does not have an in-app AI chat")
    expect(llmsContent).toContain("BYOK")
  })

  test("llms.txt explains structured memory without pre-built exam material and bring-your-own-sources workflow", () => {
    const llmsContent = readFileSync(LLMS_PATH, "utf8")
    expect(llmsContent).toContain("structured memory")
    expect(llmsContent).toContain("Bring Your Own Study Sources")
    expect(llmsContent).toContain("pre-loaded study material")
    expect(llmsContent).toContain("Previous Year Questions (PYQs)")
    expect(llmsContent).toContain("coaching DPPs/sheets/test series")
    expect(llmsContent).toContain("source website links")
    expect(llmsContent).toContain("Question Bank")
  })
})
