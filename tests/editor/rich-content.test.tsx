// @ts-expect-error Bun supplies this module at test runtime; Bun types are not installed.
import { describe, expect, test } from "bun:test"
import { renderToStaticMarkup } from "react-dom/server"

import {
  DOMPURIFY_CONFIG,
  normalizeLooseBoldDelimiters,
  parseRichContentSegments,
  RichContent,
} from "@/components/tools/mock-tests/editor/rich-content"
import DOMPurify from "isomorphic-dompurify"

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

describe("RichContent diagrams (svg & mermaid)", () => {
  test("renders fenced ```svg blocks inline with safe vector primitives and attributes intact", () => {
    const svgFence = [
      "```svg",
      '<svg viewBox="0 0 240 120" xmlns="http://www.w3.org/2000/svg">',
      "  <title>Directed edge</title>",
      "  <desc>Node A connected to Node B</desc>",
      "  <defs>",
      '    <marker id="arrow" markerWidth="10" markerHeight="7" refX="9" refY="3.5" orient="auto" markerUnits="strokeWidth">',
      '      <polygon points="0 0, 10 3.5, 0 7" fill="currentColor" />',
      "    </marker>",
      "  </defs>",
      '  <circle cx="40" cy="60" r="20" stroke="currentColor" fill="none" stroke-dasharray="4 2" stroke-linecap="round" stroke-linejoin="round" stroke-opacity="0.9" fill-opacity="0.2" />',
      '  <ellipse cx="180" cy="60" rx="28" ry="18" stroke="currentColor" fill="none" />',
      '  <polyline points="60,60 110,45 150,60" stroke="currentColor" fill="none" marker-start="url(#arrow)" marker-end="url(#arrow)" transform="translate(0, 0)" />',
      '  <text x="40" y="64" dx="0" dy="0" font-size="14" font-family="sans-serif" font-weight="600" text-anchor="middle" dominant-baseline="middle"><tspan fill="currentColor">A</tspan></text>',
      "</svg>",
      "```",
    ].join("\n")

    const output = renderRich(svgFence)
    expect(output).toContain("<figure")
    expect(output).toContain("overflow-x-auto")
    expect(output).toContain("bg-card")
    expect(output).toContain("text-foreground")
    expect(output).not.toContain("<pre>")
    expect(output).toContain("<svg")
    expect(output).toContain('viewBox="0 0 240 120"')
    expect(output).toContain("<title>Directed edge</title>")
    expect(output).toContain("<desc>Node A connected to Node B</desc>")
    expect(output).toContain("<defs>")
    expect(output).toContain("<marker")
    expect(output).toContain('id="arrow"')
    expect(output).toContain('markerWidth="10"')
    expect(output).toContain('markerHeight="7"')
    expect(output).toContain('refX="9"')
    expect(output).toContain('refY="3.5"')
    expect(output).toContain('orient="auto"')
    expect(output).toContain('markerUnits="strokeWidth"')
    expect(output).toContain("<polygon")
    expect(output).toContain('points="0 0, 10 3.5, 0 7"')
    expect(output).toContain("<circle")
    expect(output).toContain('cx="40"')
    expect(output).toContain('cy="60"')
    expect(output).toContain('r="20"')
    expect(output).toContain('stroke-dasharray="4 2"')
    expect(output).toContain('stroke-linecap="round"')
    expect(output).toContain('stroke-linejoin="round"')
    expect(output).toContain('stroke-opacity="0.9"')
    expect(output).toContain('fill-opacity="0.2"')
    expect(output).toContain("<ellipse")
    expect(output).toContain('rx="28"')
    expect(output).toContain('ry="18"')
    expect(output).toContain("<polyline")
    expect(output).toContain('marker-start="url(#arrow)"')
    expect(output).toContain('marker-end="url(#arrow)"')
    expect(output).toContain('transform="translate(0, 0)"')
    expect(output).toContain("<text")
    expect(output).toContain('font-size="14"')
    expect(output).toContain('font-family="sans-serif"')
    expect(output).toContain('font-weight="600"')
    expect(output).toContain('text-anchor="middle"')
    expect(output).toContain('dominant-baseline="middle"')
    expect(output).toContain("<tspan")
  })

  test("strips XSS payloads inside ```svg blocks completely", () => {
    const xssSvg = [
      "```svg",
      '<svg viewBox="0 0 100 100" onload="alert(1)">',
      "  <script>alert('xss')</script>",
      '  <foreignObject x="0" y="0" width="100" height="100">',
      '    <div xmlns="http://www.w3.org/1999/xhtml" onclick="alert(2)">bad</div>',
      "  </foreignObject>",
      '  <animate attributeName="x" values="0;10" dur="1s" onbegin="alert(3)" />',
      '  <circle cx="50" cy="50" r="20" onclick="alert(4)" stroke="currentColor" fill="none" />',
      '  <style>svg { display: none; }</style>',
      "</svg>",
      "```",
    ].join("\n")

    const output = renderRich(xssSvg)
    expect(output).not.toContain("<script")
    expect(output).not.toContain("onload")
    expect(output).not.toContain("onclick")
    expect(output).not.toContain("onbegin")
    expect(output).not.toContain("<foreignObject")
    expect(output).not.toContain("<foreignobject")
    expect(output).not.toContain("<animate")
    expect(output).not.toContain("<style")
    expect(output).toContain("<circle")
    expect(output).toContain('cx="50"')
  })

  test("keeps fenced ```xml blocks rendered as code blocks instead of inline SVG", () => {
    const xmlFence = [
      "```xml",
      '<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" /></svg>',
      "```",
    ].join("\n")

    const output = renderRich(xmlFence)
    expect(output).toContain("<pre>")
    expect(output).toContain("<code")
    expect(output).toContain("&lt;svg")
    expect(output).not.toContain("<figure")
  })

  test("detects ```mermaid blocks in order without leaking raw text and preserves surrounding math, tables, svg, and code", () => {
    const mixed = [
      "Consider the automaton below with cost $x_1^2$:",
      "",
      "```mermaid",
      "stateDiagram-v2",
      "  [*] --> q0",
      "  q0 --> q1 : $a$",
      "```",
      "",
      "| State | Next |",
      "| --- | --- |",
      "| q0 | q1 |",
      "",
      "```svg",
      '<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="10" stroke="currentColor" fill="none" /></svg>',
      "```",
      "",
      "```ts",
      "const ok = true",
      "```",
    ].join("\n")

    const segments = parseRichContentSegments(mixed)
    expect(segments.map((s) => s.type)).toEqual([
      "html",
      "mermaid",
      "html",
      "svg",
      "html",
    ])

    expect(segments[0]).toMatchObject({ type: "html" })
    if (segments[0].type === "html") {
      expect(segments[0].html).toContain('class="katex"')
    }
    expect(segments[1]).toEqual({
      type: "mermaid",
      code: "stateDiagram-v2\n  [*] --> q0\n  q0 --> q1 : $a$",
    })
    if (segments[2].type === "html") {
      expect(segments[2].html).toContain("<table")
      expect(segments[2].html).toContain("<td>q0</td>")
    }
    if (segments[3].type === "svg") {
      expect(segments[3].svg).toContain("<circle")
    }
    if (segments[4].type === "html") {
      expect(segments[4].html).toContain("<pre>")
      expect(segments[4].html).toContain("const ok = true")
    }

    const ssrOutput = renderRich(mixed)
    expect(ssrOutput).not.toContain("stateDiagram-v2")
    expect(ssrOutput).not.toContain("```mermaid")
    expect(ssrOutput).toContain('aria-label="Loading diagram"')
    expect(ssrOutput).toContain('class="katex"')
    expect(ssrOutput).toContain("<table")
    expect(ssrOutput).toContain("<figure")
    expect(ssrOutput).toContain("<circle")
    expect(ssrOutput).toContain("<pre>")
  })

  test("does not parse 4-backtick literal ```mermaid spans as diagrams and preserves $ inside ```svg text", () => {
    const literal = "Use ```` ```mermaid stateDiagram-v2 ``` ```` in Markdown"
    const literalSegments = parseRichContentSegments(literal)
    expect(literalSegments).toHaveLength(1)
    expect(literalSegments[0].type).toBe("html")
    if (literalSegments[0].type === "html") {
      expect(literalSegments[0].html).toContain("<code>")
      expect(literalSegments[0].html).toContain("```mermaid")
    }

    const svgWithDollars = [
      "```svg",
      '<svg viewBox="0 0 120 40"><text x="10" y="25">$5 and $10</text></svg>',
      "```",
    ].join("\n")
    const svgOut = renderRich(svgWithDollars)
    expect(svgOut).toContain("$5 and $10")
    expect(svgOut).not.toContain("katex")
  })

  test("normalizes mid-line ```mermaid fences into mermaid segments", () => {
    const inlineMermaid = "Diagram: ```mermaid graph LR; A-->B ```"
    const segments = parseRichContentSegments(inlineMermaid)
    expect(segments.map((s) => s.type)).toEqual(["html", "mermaid"])
    expect(segments[1]).toEqual({
      type: "mermaid",
      code: "graph LR; A-->B",
    })
  })

  test("DOMPURIFY_CONFIG preserves safe Mermaid-style SVG CSS vars and strips unsafe foreignObject", () => {
    const sample =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 80" style="max-width:180px;--_mb:#f0f1fe;--_nt:#111"><g><rect x="0" y="0" width="80" height="40" rx="6" fill="var(--_mb)" /><text x="40" y="20" text-anchor="middle">Node</text></g><foreignObject><div>bad</div></foreignObject></svg>'
    const clean = DOMPurify.sanitize(sample, DOMPURIFY_CONFIG)
    expect(clean).toContain("--_mb")
    expect(clean).toContain("<text")
    expect(clean).toContain(">Node<")
    expect(clean).not.toContain("foreignobject")
    expect(clean).not.toContain("foreignObject")
  })
})

describe("normalizeLooseBoldDelimiters and RichContent loose bold", () => {
  test("normalizes scraped PYQ bold delimiters with internal spaces", () => {
    expect(
      normalizeLooseBoldDelimiters("So, **(A)** and** (D) **are eliminated.")
    ).toBe("So, **(A)** and **(D)** are eliminated.")
    expect(normalizeLooseBoldDelimiters("**(C) **eliminated.")).toBe(
      "**(C)** eliminated."
    )
    expect(normalizeLooseBoldDelimiters("** (B) **")).toBe("**(B)**")

    const out1 = renderRich("So, **(A)** and** (D) **are eliminated.")
    expect(out1).toContain("<strong>(A)</strong>")
    expect(out1).toContain("<strong>(D)</strong>")
    expect(out1).not.toContain("**")

    const out2 = renderRich("**(C) **eliminated.")
    expect(out2).toContain("<strong>(C)</strong> eliminated.")
    expect(out2).not.toContain("**")
  })

  test("preserves valid tight bold, unpaired C pointers, inline code, and math", () => {
    expect(normalizeLooseBoldDelimiters("**Answer is (B).**")).toBe(
      "**Answer is (B).**"
    )
    expect(normalizeLooseBoldDelimiters("int **ptr = &p;")).toBe(
      "int **ptr = &p;"
    )
    expect(normalizeLooseBoldDelimiters("int **ptr = &p; and **bold**")).toBe(
      "int **ptr = &p; and **bold**"
    )
    expect(normalizeLooseBoldDelimiters("***triple***")).toBe("***triple***")

    const validOut = renderRich("**Answer is (B).**")
    expect(validOut).toContain("<strong>Answer is (B).</strong>")

    const ptrOut = renderRich("Use int **ptr = &amp;p; safely.")
    expect(ptrOut).toContain("int **ptr")
    expect(ptrOut).not.toContain("<strong>")

    const codeOut = renderRich("Literal `**(C) **` stays code.")
    expect(codeOut).toContain("<code>**(C) **</code>")
    expect(codeOut).not.toContain("<strong>")

    const mathOut = renderRich("Count pairs: $n * (n - 1)$")
    expect(mathOut).toContain('class="katex"')
    expect(mathOut).not.toContain("<strong>")
  })
})

describe("RichContent image sizing and zoom integration", () => {
  test("renders images without mounting a Dialog portal at rest", () => {
    const output = renderRich(
      "![Tall circuit diagram](https://example.com/circuit.png)"
    )
    expect(output).toContain("<img")
    expect(output).toContain('src="https://example.com/circuit.png"')
    expect(output).toContain('alt="Tall circuit diagram"')
    expect(output).not.toContain('data-slot="dialog"')
  })
})
