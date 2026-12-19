// @ts-expect-error Bun supplies this module at test runtime; Bun types are not installed.
import { describe, expect, test } from "bun:test"
import { renderToStaticMarkup } from "react-dom/server"

import { RichContent } from "@/components/tools/mock-tests/editor/rich-content"

function renderRich(html: string) {
  return renderToStaticMarkup(<RichContent html={html} />)
}

describe("RichContent challenger regression tests", () => {
  test("sanitizes SVG, MathML mXSS, TipTap-looking onclick, and Markdown data:text/html XSS vectors", () => {
    const svgOnload = renderRich('<svg onload="alert(1)">hello</svg>')
    expect(svgOnload).not.toContain("onload")

    const svgAnimate = renderRich('<svg><animate onbegin="alert(1)" /></svg>')
    expect(svgAnimate).not.toContain("onbegin")
    expect(svgAnimate).not.toContain("<animate")

    const mathScript = renderRich(
      "<math><mtext><script>alert(1)</script></mtext></math>"
    )
    expect(mathScript).not.toContain("<script")

    const mathImgOnerror = renderRich(
      "<math><mtext><img src=x onerror=alert(1)></mtext></math>"
    )
    expect(mathImgOnerror).not.toContain("onerror")

    const mathMxss = renderRich(
      '<math><mtext><table><mglyph><style><!--</style><img title="--&gt;&lt;img src=x onerror=alert(1)&gt;">'
    )
    expect(mathMxss).not.toContain("onerror")
    expect(mathMxss).not.toContain("<style")

    const tiptapOnclick = renderRich('<p onclick="alert(1)">Click me</p>')
    expect(tiptapOnclick).not.toContain("onclick")
    expect(tiptapOnclick).toContain("<p>Click me</p>")

    const mdDataHtml = renderRich(
      "[evil](data:text/html,<script>alert(1)</script>)"
    )
    expect(mdDataHtml).not.toContain("data:text/html")

    const mdDataBase64 = renderRich(
      "[evil](data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==)"
    )
    expect(mdDataBase64).not.toContain("data:text/html")
  })

  test("sanitizes TipTap-looking HTML with data:text/html, entity-encoded javascript:, formaction, and SVG animate href", () => {
    const tiptapDataBase64 = renderRich(
      '<p><a href="data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==">click</a></p>'
    )
    expect(tiptapDataBase64).not.toContain("data:text/html")

    const tiptapEntityJs = renderRich(
      '<p><a href="&#106;avascript:alert(1)">click</a></p>'
    )
    expect(tiptapEntityJs).not.toContain("&#106;avascript:")
    expect(tiptapEntityJs).not.toContain("javascript:")

    const tiptapTabJs = renderRich(
      '<p><a href="java&#x09;script:alert(1)">click</a></p>'
    )
    expect(tiptapTabJs).not.toContain("java&#x09;script:")
    expect(tiptapTabJs).not.toContain("javascript:")

    const tiptapFormaction = renderRich(
      '<p><button formaction="javascript:alert(1)">click</button></p>'
    )
    expect(tiptapFormaction).not.toContain("javascript:")

    const tiptapSvgAnimate = renderRich(
      '<p><svg><animate attributeName="href" values="javascript:alert(1)" /></svg></p>'
    )
    expect(tiptapSvgAnimate).not.toContain("javascript:")

    const tiptapSvgGOnload = renderRich(
      '<p><svg><g onload="alert(1)"><path d="M0 0"></path></g></svg></p>'
    )
    expect(tiptapSvgGOnload).not.toContain("onload")

    const tiptapVbscript = renderRich(
      '<p><a href="vbscript:msgbox(1)">click</a></p>'
    )
    expect(tiptapVbscript).not.toContain("vbscript:")

    const tiptapTaskList = renderRich(
      '<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked="checked" disabled="disabled"><span></span></label><div><p>Done</p></div></li></ul>'
    )
    expect(tiptapTaskList).toContain('data-type="taskList"')
    expect(tiptapTaskList).toContain('type="checkbox"')
    expect(tiptapTaskList).toContain("<p>Done</p>")
  })

  test("renders LaTeX comparisons (< / >), unclosed dollars, multiple inline fences, and inline code $$ deterministically", () => {
    const latexLtGt = renderRich("If $x < 5$ and $y > 2$, find $a < b < c$.")
    expect(latexLtGt).toContain('class="katex"')
    expect(latexLtGt).not.toContain("<5")

    const standaloneLt = renderRich("$x < 5$")
    expect(standaloneLt).toContain('class="katex"')
    expect(standaloneLt).not.toContain("<p>")

    const unclosedSingle = renderRich("Price is $5 and $x is unclosed")
    expect(unclosedSingle).not.toContain("katex")
    expect(unclosedSingle).toContain("$5 and $x is unclosed")

    const unclosedDouble = renderRich("Display $$x + 1 is unclosed")
    expect(unclosedDouble).not.toContain("katex")
    expect(unclosedDouble).toContain("$$x + 1 is unclosed")

    const multipleFences = renderRich(
      "First ```c int a = 1; ``` then ```py x = 2 ``` end"
    )
    expect(multipleFences.match(/<pre><code/g)).toHaveLength(2)
    expect(multipleFences).toContain("int a = 1;")
    expect(multipleFences).toContain("x = 2")

    const adjacentFences = renderRich("```c a=1 ``` ```py b=2 ```")
    expect(adjacentFences.match(/<pre><code/g)).toHaveLength(2)

    const inlineDoubleDollar = renderRich("Use `$$x^2$$` literally")
    expect(inlineDoubleDollar).toContain("<code>$$x^2$$</code>")
    expect(inlineDoubleDollar).not.toContain("katex")

    const complex =
      "Compute $x_1^2 + y_2^2$ with ```c int a = 1; ``` and **bold**"
    expect(renderRich(complex)).toBe(renderRich(complex))
  })

  test("keeps $ math literal inside nested double-backtick code spans and preserves 4-backtick spans wrapping triple backticks", () => {
    const nestedMath = renderRich("Use `` `$x$` `` literally")
    expect(nestedMath).toContain("<code>`$x$`</code>")
    expect(nestedMath).not.toContain("katex")

    const fourBacktickTriple = renderRich(
      "Use ```` ```c int a = 1;``` ```` literally"
    )
    expect(fourBacktickTriple).toContain("<code>```c int a = 1;```</code>")
    expect(fourBacktickTriple).not.toContain("<pre>")
    expect(fourBacktickTriple).not.toContain("<p>")

    const fourBacktickMath = renderRich(
      "Use ```` ```$x$``` ```` literally"
    )
    expect(fourBacktickMath).toContain("<code>```$x$```</code>")
    expect(fourBacktickMath).not.toContain("katex")

    const escapedBacktickMath = renderRich("Literal \\`$x$\\` math")
    expect(escapedBacktickMath).toContain('class="katex"')
  })
})
