// @ts-expect-error Bun supplies this module at test runtime; Bun types are not installed.
import { describe, expect, test } from "bun:test"
import { renderToStaticMarkup } from "react-dom/server"

import { MarkdownContent } from "@/components/editor/markdown-content"
import { AssessmentInstructionContent } from "@/components/tools/mock-tests/editor/assessment-instruction-content"

function render(markdown: string) {
  return renderToStaticMarkup(<MarkdownContent markdown={markdown} />)
}

test("assessment instructions render raw and pasted Markdown while preserving rich editor HTML", () => {
  const raw =
    "### Candidate protocol\n\n1. **Clock & duration:** 60 min\n   - Check the timer\n2. Bring a pencil"
  const wrapped =
    "<p>### Candidate protocol</p><p>1. **Clock &amp; duration:** 60 min<br>   - Check the timer<br>2. Bring a pencil</p>"
  for (const content of [raw, wrapped]) {
    const html = renderToStaticMarkup(
      <AssessmentInstructionContent content={content} />
    )
    expect(html).toMatch(/<h3[^>]*>Candidate protocol<\/h3>/)
    expect(html).toContain("<ol")
    expect(html).toMatch(/60 min<ul[^>]*><li>Check the timer<\/li><\/ul><\/li>/)
    expect(html).toMatch(/<strong[^>]*>Clock &amp; duration:<\/strong>/)
  }
  const html = renderToStaticMarkup(
    <AssessmentInstructionContent content="<p><strong>Keep the editor’s formatting.</strong></p>" />
  )
  expect(html).toContain("<strong>Keep the editor’s formatting.</strong>")
})

describe("MarkdownContent", () => {
  test("renders the editor's core block and inline Markdown", () => {
    const html = render(
      [
        "## Build **carefully**",
        "",
        "Keep *context* in [the wiki](https://example.com/docs).",
        "",
        "- First item",
        "- Second `item`",
        "",
        "3. Third",
        "4. Fourth",
      ].join("\n")
    )

    expect(html).toContain("<h2")
    expect(html).toContain("Build <strong")
    expect(html).toContain("<em>context</em>")
    expect(html).toContain('href="https://example.com/docs"')
    expect(html).toContain("<ul")
    expect(html).toContain('<ol start="3"')
    expect(html).toContain("<code")
  })

  test("preserves and labels fenced code without interpreting Markdown", () => {
    const html = render("```ts\nconst value = '<safe>'\n**not strong**\n```")

    expect(html).toContain('data-language="ts"')
    expect(html).toContain("const value = &#x27;&lt;safe&gt;&#x27;")
    expect(html).toContain("**not strong**")
    expect(html).not.toContain("<strong")
  })

  test("keeps raw HTML inert and rejects unsafe link schemes", () => {
    const html = render(
      '<script>alert("x")</script> [unsafe](javascript:alert(1)) [safe](/wiki/start)'
    )

    expect(html).toContain("&lt;script&gt;")
    expect(html).not.toContain("<script>")
    expect(html).not.toContain("javascript:")
    expect(html).toContain(">unsafe</span>")
    expect(html).toContain('href="/wiki/start"')
  })
})
