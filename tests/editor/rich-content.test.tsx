// @ts-expect-error Bun supplies this module at test runtime; Bun types are not installed.
import { describe, expect, test } from "bun:test"
import { renderToStaticMarkup } from "react-dom/server"

import { RichContent } from "@/components/tools/mock-tests/editor/rich-content"

function renderRich(
  html: string,
  props?: { className?: string; style?: React.CSSProperties }
) {
  return renderToStaticMarkup(<RichContent html={html} {...props} />)
}

describe("RichContent", () => {
  test("preserves existing TipTap block HTML and math atom attributes unchanged", () => {
    const tiptapSamples = [
      '<p>Paragraph with <strong>bold</strong> and <em>italic</em></p>',
      '<div class="custom-box"><p>Nested</p></div>',
      "<pre><code>const x = 1;</code></pre>",
      "<table><thead><tr><th>Key</th></tr></thead><tbody><tr><td>Val</td></tr></tbody></table>",
      "<ul><li>Item 1</li></ul>",
      "<ol><li>Step 1</li></ol>",
      "<h1>Title</h1><h6>Sub</h6>",
    ]

    for (const sample of tiptapSamples) {
      const output = renderRich(sample)
      expect(output).toContain('class="rich-text"')
      expect(output).toContain(sample)
    }

    const inlineMath = renderRich(
      '<p>Inline <span data-math-inline="true" data-tex="x^2"></span></p>'
    )
    expect(inlineMath).toContain('data-math-inline="true"')
    expect(inlineMath).toContain('data-tex="x^2"')

    const blockMath = renderRich(
      '<div data-math-block="true" data-tex="\\frac{1}{2}"></div>'
    )
    expect(blockMath).toContain('data-math-block="true"')
    expect(blockMath).toContain('data-tex="\\frac{1}{2}"')
  })

  test("renders GFM Markdown (emphasis, code, lists, blockquotes, tables, strikethrough, links)", () => {
    const md = [
      "## Summary",
      "",
      "Use **bold**, *italic*, ~~deprecated~~, and `inline_code` with [docs](https://example.com/docs).",
      "",
      "> Important note",
      "",
      "- Alpha",
      "- Beta",
      "",
      "1. First",
      "2. Second",
      "",
      "| Alg | Complexity |",
      "| --- | --- |",
      "| BFS | O(V + E) |",
    ].join("\n")

    const output = renderRich(md)
    expect(output).toContain("<h2")
    expect(output).toContain("<strong>bold</strong>")
    expect(output).toContain("<em>italic</em>")
    expect(output).toContain("<del>deprecated</del>")
    expect(output).toContain("<code>inline_code</code>")
    expect(output).toContain('href="https://example.com/docs"')
    expect(output).toContain("<blockquote")
    expect(output).toContain("<ul")
    expect(output).toContain("<ol")
    expect(output).toContain("<table")
    expect(output).toContain("<th>Alg</th>")
    expect(output).toContain("<td>BFS</td>")
  })

  test("does not misclassify comparison operators (< / >) as TipTap HTML", () => {
    const output = renderRich("If **x** < 5 and y > 2 then **true**")
    expect(output).toContain("<strong>x</strong>")
    expect(output).toContain("<strong>true</strong>")
    expect(output).toContain("&lt; 5")
    expect(output).toContain("&gt; 2")
  })

  test("normalizes mid-line triple-backtick code fences into <pre><code> blocks", () => {
    const withLang = renderRich("text ```c int a = 1; ```")
    expect(withLang).toContain("<pre>")
    expect(withLang).toContain("<code")
    expect(withLang).toContain("int a = 1;")

    const withoutLang = renderRich("```int a = 1;```")
    expect(withoutLang).toContain("<pre>")
    expect(withoutLang).toContain("<code")
    expect(withoutLang).toContain("int a = 1;")

    const attachedPrefix = renderRich("Given:```c\nint a=1;\n```")
    expect(attachedPrefix).toContain("<pre>")
    expect(attachedPrefix).toContain("int a=1;")

    const multiline = renderRich("```ts\nconst answer = 42;\n```")
    expect(multiline).toContain("<pre>")
    expect(multiline).toContain("const answer = 42;")
  })

  test("protects $...$ and $$...$$ math from Markdown parsing while keeping currency and code-span $VAR literal", () => {
    const mathOutput = renderRich(
      "Compute $x_1 * y_2 + \\frac{a}{b}$ and set ${0, 1, 2}$:\n\n$$a_1 * b_2 = \\sum_{i=1}^n x_i$$"
    )
    expect(mathOutput).toContain('class="math-inline"')
    expect(mathOutput).toContain('class="math-block"')
    expect(mathOutput).toContain('class="katex"')
    expect(mathOutput).not.toContain("<em>")

    const currencyOutput = renderRich("This costs $5 and $10 total.")
    expect(currencyOutput).toContain("$5 and $10")
    expect(currencyOutput).not.toContain("katex")

    const codeVarOutput = renderRich(
      "Read `$PATH` and `$HOME` in:\n\n```bash\necho $PATH\n```"
    )
    expect(codeVarOutput).toContain("<code>$PATH</code>")
    expect(codeVarOutput).toContain("<code>$HOME</code>")
    expect(codeVarOutput).toContain("echo $PATH")
    expect(codeVarOutput).not.toContain("katex")
  })

  test("renders single-line option strings without an outer <p> wrapper", () => {
    const plainOption = renderRich("**Option A**: $x_1^2$")
    expect(plainOption).toContain("<strong>Option A</strong>")
    expect(plainOption).toContain('class="katex"')
    expect(plainOption).not.toContain("<p>")
  })

  test("sanitizes XSS payloads while preserving KaTeX HTML/MathML/SVG and data-math attributes", () => {
    const xssMarkdown = [
      '<script>alert("xss")</script>',
      '<iframe src="https://evil.example"></iframe>',
      '<img src="https://example.com/ok.png" onerror="alert(1)" alt="ok">',
      '<div onclick="alert(2)">Click</div>',
      "[bad](javascript:alert(1))",
      "",
      "Valid math: $\\sqrt{\\frac{a}{b}}$",
    ].join("\n")

    const output = renderRich(xssMarkdown)
    expect(output).not.toContain("<script")
    expect(output).not.toContain("<iframe")
    expect(output).not.toContain("onerror")
    expect(output).not.toContain("onclick")
    expect(output).not.toContain("javascript:")
    expect(output).toContain('class="katex"')
    expect(output).toContain("<svg")
    expect(output).toContain("<path")
  })
})
