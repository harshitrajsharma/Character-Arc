"use client"

import React, { useLayoutEffect, useMemo, useRef, useState } from "react"
import dynamic from "next/dynamic"
import DOMPurify from "isomorphic-dompurify"
import { Marked } from "marked"
import { XIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import {
  legacyMathToHtml,
  normalizeLegacyTex,
  renderTex,
  tokenizeLegacyMathWithRanges,
} from "@/components/tools/mock-tests/editor/legacy-math"

const MermaidDiagram = dynamic(
  () =>
    import("@/components/tools/mock-tests/editor/mermaid-diagram").then(
      (mod) => mod.MermaidDiagram
    ),
  {
    ssr: false,
    loading: () => (
      <div
        aria-label="Loading diagram"
        className="my-3 h-28 w-full animate-pulse rounded-xl bg-muted/50"
      />
    ),
  }
)

const TIPTAP_HTML_PATTERN =
  /^\s*<(?:p|div|pre|table|ul|ol|blockquote|h[1-6]|hr|figure)\b[^>]*>|data-math-(?:inline|block)\b/i

const KNOWN_FENCE_LANGUAGES = new Set([
  "c",
  "cpp",
  "c++",
  "cc",
  "cxx",
  "h",
  "hpp",
  "cs",
  "csharp",
  "java",
  "py",
  "python",
  "python3",
  "js",
  "javascript",
  "ts",
  "typescript",
  "tsx",
  "jsx",
  "mjs",
  "cjs",
  "sql",
  "mysql",
  "postgres",
  "postgresql",
  "sqlite",
  "plsql",
  "bash",
  "sh",
  "shell",
  "zsh",
  "powershell",
  "ps1",
  "cmd",
  "bat",
  "go",
  "golang",
  "rust",
  "rs",
  "rb",
  "ruby",
  "php",
  "html",
  "xml",
  "svg",
  "mermaid",
  "css",
  "scss",
  "sass",
  "less",
  "json",
  "jsonc",
  "yaml",
  "yml",
  "toml",
  "ini",
  "md",
  "markdown",
  "tex",
  "latex",
  "r",
  "scala",
  "kt",
  "kotlin",
  "swift",
  "dart",
  "perl",
  "pl",
  "lua",
  "hs",
  "haskell",
  "ml",
  "ocaml",
  "lisp",
  "scheme",
  "clojure",
  "elixir",
  "ex",
  "erlang",
  "erl",
  "fortran",
  "f90",
  "cobol",
  "pascal",
  "asm",
  "nasm",
  "mips",
  "riscv",
  "verilog",
  "v",
  "sv",
  "systemverilog",
  "vhdl",
  "matlab",
  "octave",
  "julia",
  "jl",
  "diff",
  "patch",
  "http",
  "graphql",
  "gql",
  "dockerfile",
  "docker",
  "makefile",
  "cmake",
  "nginx",
  "regex",
  "txt",
  "text",
  "plaintext",
  "console",
  "terminal",
  "output",
  "pseudocode",
  "pseudo",
  "algo",
  "algorithm",
])

const BLOCK_CONSTRUCT_PATTERN =
  /```|\n|^(?:#{1,6}[ \t]|>[ \t]|[-*+][ \t]|\d+[.)][ \t]|(?:[-*_][ \t]*){3,}$)|(?:^|\|)[ \t]*:?-{3,}:?[ \t]*(?:\||$)/

const markdownParser = new Marked({
  gfm: true,
  breaks: false,
})

export const DOMPURIFY_CONFIG = {
  ALLOWED_TAGS: [
    "p",
    "br",
    "strong",
    "b",
    "em",
    "i",
    "del",
    "s",
    "u",
    "sub",
    "sup",
    "mark",
    "code",
    "pre",
    "blockquote",
    "ul",
    "ol",
    "li",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "hr",
    "figure",
    "figcaption",
    "table",
    "colgroup",
    "col",
    "thead",
    "tbody",
    "tr",
    "th",
    "td",
    "a",
    "img",
    "span",
    "div",
    "label",
    "input",
    // KaTeX MathML / HTML / SVG tags + safe vector diagram primitives
    "math",
    "semantics",
    "mrow",
    "mi",
    "mo",
    "mn",
    "msup",
    "msub",
    "mfrac",
    "mtext",
    "mspace",
    "msqrt",
    "mroot",
    "mover",
    "munder",
    "munderover",
    "mtable",
    "mtr",
    "mtd",
    "annotation",
    "svg",
    "path",
    "line",
    "rect",
    "g",
    "circle",
    "ellipse",
    "polygon",
    "polyline",
    "text",
    "tspan",
    "defs",
    "marker",
    "title",
    "desc",
  ],
  ALLOWED_ATTR: [
    "class",
    "style",
    "aria-hidden",
    "data-math-inline",
    "data-math-block",
    "data-tex",
    "data-type",
    "data-checked",
    "data-color",
    "href",
    "target",
    "rel",
    "src",
    "alt",
    "title",
    "start",
    "colspan",
    "rowspan",
    "colwidth",
    "align",
    "type",
    "checked",
    "disabled",
    "viewBox",
    "preserveAspectRatio",
    "d",
    "width",
    "height",
    "x1",
    "y1",
    "x2",
    "y2",
    "xmlns",
    "stroke",
    "fill",
    "stroke-width",
    "cx",
    "cy",
    "r",
    "rx",
    "ry",
    "x",
    "y",
    "dx",
    "dy",
    "points",
    "transform",
    "stroke-dasharray",
    "stroke-linecap",
    "stroke-linejoin",
    "stroke-opacity",
    "fill-opacity",
    "marker-start",
    "marker-end",
    "markerWidth",
    "markerHeight",
    "refX",
    "refY",
    "orient",
    "markerUnits",
    "id",
    "font-size",
    "font-family",
    "font-weight",
    "text-anchor",
    "dominant-baseline",
  ],
  FORBID_TAGS: [
    "script",
    "iframe",
    "object",
    "embed",
    "style",
    "form",
    "button",
    "animate",
    "animatemotion",
    "animatetransform",
    "set",
    "mglyph",
    "foreignobject",
  ],
  FORBID_ATTR: ["formaction"],
  ALLOW_DATA_ATTR: false,
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function pickSentinel(source: string, tag: string): string {
  let prefix = `\uE000${tag}`
  while (source.includes(prefix)) {
    prefix += "X"
  }
  return prefix
}

type ScannedCodeResult = {
  codeMasked: string
  codeBlocks: string[]
  hasFencedCodeBlock: boolean
}

function findNextExactBacktickRun(
  source: string,
  from: number,
  targetLen: number,
  stopAtBlankLine: boolean
): number {
  let i = from
  while (i < source.length) {
    if (stopAtBlankLine && source[i] === "\n") {
      let j = i + 1
      while (j < source.length && (source[j] === " " || source[j] === "\t")) {
        j++
      }
      if (j < source.length && source[j] === "\n") {
        return -1
      }
    }
    if (source[i] === "`") {
      let runLen = 1
      while (i + runLen < source.length && source[i + runLen] === "`") {
        runLen++
      }
      if (runLen === targetLen) {
        return i
      }
      i += runLen
      continue
    }
    i++
  }
  return -1
}

function findClosingMultilineFence(
  source: string,
  fromAfterOpeningNewline: number,
  minFenceLen: number
): number | null {
  let lineStart = fromAfterOpeningNewline
  while (lineStart <= source.length) {
    const nextNl = source.indexOf("\n", lineStart)
    const lineEnd = nextNl === -1 ? source.length : nextNl
    const line = source.slice(lineStart, lineEnd)
    const closeMatch = /^ {0,3}(`{3,})[ \t]*$/.exec(line)
    if (closeMatch && closeMatch[1].length >= minFenceLen) {
      return lineEnd
    }
    if (nextNl === -1) break
    lineStart = nextNl + 1
  }
  return null
}

function formatInlineTripleFence(inner: string): string {
  const trimmed = inner.trim()
  if (!trimmed) return `\`\`\`${inner}\`\`\``

  let lang = ""
  let code = trimmed
  const langMatch = /^([a-zA-Z0-9_+-]+)[ \t]+([\s\S]+)$/.exec(trimmed)
  if (
    langMatch &&
    KNOWN_FENCE_LANGUAGES.has(langMatch[1].toLowerCase()) &&
    !/^[=+\-*/<>!&|,;)]/.test(langMatch[2])
  ) {
    lang = langMatch[1]
    code = langMatch[2]
  }
  return `\`\`\`${lang}\n${code}\n\`\`\``
}

function scanAndNormalizeCode(
  input: string,
  codeSentinel: string
): ScannedCodeResult {
  const source = input.replace(/\r\n?/g, "\n")
  if (!source.includes("`")) {
    return { codeMasked: source, codeBlocks: [], hasFencedCodeBlock: false }
  }

  const codeBlocks: string[] = []
  const out: string[] = []
  let hasFencedCodeBlock = false
  let cursor = 0
  let i = 0

  const pushMasked = (codeText: string) => {
    const token = `${codeSentinel}${codeBlocks.length}\uE001`
    codeBlocks.push(codeText)
    out.push(token)
  }

  while (i < source.length) {
    if (source[i] !== "`") {
      i++
      continue
    }

    let backslashes = 0
    for (let k = i - 1; k >= 0 && source[k] === "\\"; k--) {
      backslashes++
    }
    if (backslashes % 2 === 1) {
      i++
      continue
    }

    let runLen = 1
    while (i + runLen < source.length && source[i + runLen] === "`") {
      runLen++
    }

    const lineStart = source.lastIndexOf("\n", i - 1) + 1
    const prefixOnLine = source.slice(lineStart, i)
    const isLineStartFence = /^ {0,3}$/.test(prefixOnLine)

    if (runLen >= 3 && isLineStartFence) {
      const openingNl = source.indexOf("\n", i + runLen)
      if (openingNl !== -1) {
        const closingEnd = findClosingMultilineFence(
          source,
          openingNl + 1,
          runLen
        )
        if (closingEnd !== null) {
          if (i > cursor) out.push(source.slice(cursor, i))
          pushMasked(source.slice(i, closingEnd))
          hasFencedCodeBlock = true
          i = closingEnd
          cursor = i
          continue
        }
      }
    }

    if (runLen === 3) {
      const closeIdx = findNextExactBacktickRun(source, i + 3, 3, false)
      if (closeIdx !== -1) {
        const inner = source.slice(i + 3, closeIdx)
        const afterEnd = closeIdx + 3
        if (i > cursor) out.push(source.slice(cursor, i))

        let blockText: string
        if (inner.includes("\n")) {
          const body = inner.endsWith("\n") ? inner : `${inner}\n`
          blockText = `\`\`\`${body}\`\`\``
        } else {
          blockText = formatInlineTripleFence(inner)
        }

        const beforeChar = i > 0 ? source[i - 1] : ""
        const afterChar = afterEnd < source.length ? source[afterEnd] : ""
        const leading =
          i === 0 || source.slice(0, i).endsWith("\n\n")
            ? ""
            : beforeChar === "\n"
              ? "\n"
              : "\n\n"
        const trailing =
          afterEnd === source.length ||
          source.slice(afterEnd).startsWith("\n\n")
            ? ""
            : afterChar === "\n"
              ? "\n"
              : "\n\n"

        out.push(leading)
        pushMasked(blockText)
        out.push(trailing)
        hasFencedCodeBlock = true
        i = afterEnd
        cursor = i
        continue
      }
    }

    const closeIdx = findNextExactBacktickRun(source, i + runLen, runLen, true)
    if (closeIdx !== -1) {
      if (i > cursor) out.push(source.slice(cursor, i))
      pushMasked(source.slice(i, closeIdx + runLen))
      i = closeIdx + runLen
      cursor = i
      continue
    }

    i += runLen
  }

  if (cursor < source.length) {
    out.push(source.slice(cursor))
  }

  return {
    codeMasked: out.join(""),
    codeBlocks,
    hasFencedCodeBlock,
  }
}

export type RichContentSegment =
  | { type: "html"; html: string }
  | { type: "svg"; svg: string }
  | { type: "mermaid"; code: string }

function parseFencedBlock(
  blockText: string
): { lang: string; body: string } | null {
  if (!blockText.startsWith("```")) return null
  const openMatch = /^(`{3,})[ \t]*([a-zA-Z0-9_+-]*)(?:[ \t][^\n]*)?\n/.exec(
    blockText
  )
  if (!openMatch) return null
  const fenceLen = openMatch[1].length
  const lang = openMatch[2].toLowerCase()
  const afterOpen = blockText.slice(openMatch[0].length)
  const lastNl = afterOpen.lastIndexOf("\n")
  const body = lastNl === -1 ? "" : afterOpen.slice(0, lastNl)
  const closingLine = lastNl === -1 ? afterOpen : afterOpen.slice(lastNl + 1)
  const closeMatch = /^ {0,3}(`{3,})[ \t]*$/.exec(closingLine)
  if (!closeMatch || closeMatch[1].length < fenceLen) return null
  return { lang, body }
}

const TIGHT_BOLD_PATTERN =
  /(?<!\*)\*\*(?![ \t*])[^*\n](?:[^*\n]{0,118}(?<![ \t*]))?\*\*(?!\*)/g
const LOOSE_BOLD_PATTERN =
  /(?<!\*)\*\*([ \t]*)([^*\n]{1,120}?)([ \t]*)\*\*(?!\*)/g

/**
 * Normalizes single-line paired `** ... **` spans that have horizontal
 * whitespace just inside the delimiters (e.g. scraped PYQ explanations like
 * `and** (D) **are` or `**(C) **eliminated.`), while preserving already-valid
 * tight bold spans, triple asterisks, unpaired `**`, and long spans (>120 chars).
 * Expects code blocks/spans and math ranges to already be masked as sentinels.
 */
export function normalizeLooseBoldDelimiters(text: string): string {
  if (!text.includes("**")) return text

  const tightSentinel = pickSentinel(text, "CATIGHT")
  const tightSpans: string[] = []
  const masked = text.replace(TIGHT_BOLD_PATTERN, (match) => {
    const idx = tightSpans.length
    tightSpans.push(match)
    return `${tightSentinel}${idx}\uE001`
  })

  const normalized = masked.replace(
    LOOSE_BOLD_PATTERN,
    (match, lead: string, core: string, trail: string, offset: number, source: string) => {
      if (!lead && !trail) return match
      if (lead.length + core.length + trail.length > 120) return match
      const trimmed = core.trim()
      if (!trimmed) return match

      const prevChar = offset > 0 ? source[offset - 1] : undefined
      const nextChar =
        offset + match.length < source.length
          ? source[offset + match.length]
          : undefined
      const before =
        lead && prevChar !== undefined && !/[ \t\n]/.test(prevChar) ? lead : ""
      const after =
        trail && nextChar !== undefined && !/[ \t\n]/.test(nextChar) ? trail : ""
      return `${before}**${trimmed}**${after}`
    }
  )

  if (tightSpans.length === 0) return normalized
  return normalized.replace(
    new RegExp(`${escapeRegExp(tightSentinel)}(\\d+)\uE001`, "g"),
    (_, idx) => tightSpans[Number(idx)] ?? ""
  )
}

function renderMaskedMarkdownChunkToSafeHtml(
  codeMasked: string,
  codeBlocks: string[],
  codeSentinel: string,
  mathSentinel: string,
  forceBlock: boolean
): string {
  const mathRanges = tokenizeLegacyMathWithRanges(codeMasked)
  let mathMasked = codeMasked
  if (mathRanges.length > 0) {
    let cursor = 0
    const parts: string[] = []
    for (let i = 0; i < mathRanges.length; i++) {
      const range = mathRanges[i]
      parts.push(codeMasked.slice(cursor, range.from))
      parts.push(`${mathSentinel}${i}\uE001`)
      cursor = range.to
    }
    parts.push(codeMasked.slice(cursor))
    mathMasked = parts.join("")
  }

  const separatedHtmlBlocks = mathMasked.replace(
    /(<\/(?:div|p|section|article|header|footer|aside|main|nav|table|ul|ol|blockquote|h[1-6]|script|iframe|object|embed)>[ \t]*)\n(?=[ \t]*[^<\s])/gi,
    "$1\n\n"
  )

  const boldNormalized = normalizeLooseBoldDelimiters(separatedHtmlBlocks)

  const markedInput =
    codeBlocks.length > 0
      ? boldNormalized.replace(
          new RegExp(`${escapeRegExp(codeSentinel)}(\\d+)\uE001`, "g"),
          (_, idx) => codeBlocks[Number(idx)] ?? ""
        )
      : boldNormalized

  // Step 3: Parse single-line options inline (no <p> margin) vs full block GFM
  const isSingleLineInline =
    !forceBlock && !BLOCK_CONSTRUCT_PATTERN.test(codeMasked.trim())
  const parsedHtml = isSingleLineInline
    ? markdownParser.parseInline(markedInput.trim(), { async: false })
    : markdownParser.parse(markedInput, { async: false })

  // Step 4: Restore math placeholders using KaTeX
  const htmlWithMath =
    mathRanges.length > 0
      ? parsedHtml.replace(
          new RegExp(`${escapeRegExp(mathSentinel)}(\\d+)\uE001`, "g"),
          (_, idx) => {
            const token = mathRanges[Number(idx)]
            if (!token) return ""
            const rendered = renderTex(
              normalizeLegacyTex(token.tex),
              token.display
            )
            return token.display
              ? `<span class="math-block">${rendered}</span>`
              : `<span class="math-inline">${rendered}</span>`
          }
        )
      : parsedHtml

  // Step 5: Sanitize final HTML while preserving KaTeX HTML/MathML/SVG tags
  return DOMPurify.sanitize(htmlWithMath, DOMPURIFY_CONFIG)
}

export function parseRichContentSegments(raw: string): RichContentSegment[] {
  if (!raw) return []
  if (TIPTAP_HTML_PATTERN.test(raw)) {
    return [{ type: "html", html: DOMPurify.sanitize(raw, DOMPURIFY_CONFIG) }]
  }

  // Steps 1 & 2: Scan CommonMark backtick spans/fences, normalize mid-line triple fences,
  // and mask all code blocks/spans before extracting diagrams or math
  const codeSentinel = pickSentinel(raw, "CACODE")
  const mathSentinel = pickSentinel(raw, "CAMATH")

  const { codeMasked, codeBlocks, hasFencedCodeBlock } = scanAndNormalizeCode(
    raw,
    codeSentinel
  )

  const diagramMap = new Map<
    number,
    { type: "svg"; svg: string } | { type: "mermaid"; code: string }
  >()

  for (let i = 0; i < codeBlocks.length; i++) {
    const parsed = parseFencedBlock(codeBlocks[i] ?? "")
    if (!parsed) continue
    if (parsed.lang === "svg") {
      diagramMap.set(i, {
        type: "svg",
        svg: DOMPurify.sanitize(parsed.body.trim(), DOMPURIFY_CONFIG),
      })
    } else if (parsed.lang === "mermaid") {
      diagramMap.set(i, {
        type: "mermaid",
        code: parsed.body.trim(),
      })
    }
  }

  if (diagramMap.size === 0) {
    return [
      {
        type: "html",
        html: renderMaskedMarkdownChunkToSafeHtml(
          codeMasked,
          codeBlocks,
          codeSentinel,
          mathSentinel,
          hasFencedCodeBlock
        ),
      },
    ]
  }

  const segments: RichContentSegment[] = []
  const tokenRe = new RegExp(
    `${escapeRegExp(codeSentinel)}(\\d+)\uE001`,
    "g"
  )
  let cursor = 0
  let match: RegExpExecArray | null
  while ((match = tokenRe.exec(codeMasked)) !== null) {
    const idx = Number(match[1])
    const diagram = diagramMap.get(idx)
    if (!diagram) continue

    const chunk = codeMasked.slice(cursor, match.index)
    if (chunk.trim().length > 0) {
      const html = renderMaskedMarkdownChunkToSafeHtml(
        chunk,
        codeBlocks,
        codeSentinel,
        mathSentinel,
        true
      )
      if (html.trim().length > 0) {
        segments.push({ type: "html", html })
      }
    }
    segments.push(diagram)
    cursor = match.index + match[0].length
  }

  const tail = codeMasked.slice(cursor)
  if (tail.trim().length > 0) {
    const html = renderMaskedMarkdownChunkToSafeHtml(
      tail,
      codeBlocks,
      codeSentinel,
      mathSentinel,
      true
    )
    if (html.trim().length > 0) {
      segments.push({ type: "html", html })
    }
  }

  return segments
}

const pendingMath = new WeakMap<Element, () => void>()
let mathObserver: IntersectionObserver | undefined

function observeMath(element: HTMLElement, render: () => void) {
  if (typeof IntersectionObserver === "undefined") {
    render()
    return
  }

  mathObserver ??= new IntersectionObserver(
    (entries, observer) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue
        const renderTarget = pendingMath.get(target)
        observer.unobserve(target)
        pendingMath.delete(target)
        renderTarget?.()
      }
    },
    { rootMargin: "320px 0px" }
  )

  pendingMath.set(element, render)
  mathObserver.observe(element)
  return () => {
    pendingMath.delete(element)
    mathObserver?.unobserve(element)
  }
}

/**
 * Shared read-only renderer for rich question content (stems, options,
 * explanations) everywhere outside the editor: question bank, assessment
 * builder, attempt player, analysis.
 *
 * Renders the stored HTML inside `.rich-text` (shared typography with the
 * editor) and enhances math atoms (`[data-math-inline]` / `[data-math-block]`
 * with `data-tex`) with rendered KaTeX. Builder previews may defer math until
 * they approach the viewport. Legacy `$...$` / `$$...$$` is also upgraded.
 */

/**
 * Replaces legacy dollar-delimited math in plain text nodes with rendered
 * KaTeX, skipping code blocks and already-enhanced math atoms.
 */
function enhanceLegacyMath(root: HTMLElement) {
  // Use the standard SHOW_TEXT value instead of the global NodeFilter binding;
  // some browser runtimes expose the document API without that global.
  const walker = root.ownerDocument.createTreeWalker(root, 4)
  const candidates: Text[] = []
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    if (node.nodeValue?.includes("$")) {
      candidates.push(node as Text)
    }
  }
  for (const textNode of candidates) {
    const parent = textNode.parentElement
    if (parent === null) continue
    if (
      parent.closest(
        "code, pre, script, style, .math-inline, .math-block, .katex, [data-math-inline], [data-math-block]"
      )
    ) {
      continue
    }
    const html = legacyMathToHtml(textNode.nodeValue ?? "")
    if (html === null) continue
    const wrapper = document.createElement("span")
    wrapper.innerHTML = html
    textNode.replaceWith(...wrapper.childNodes)
  }
}

function areStylesEqual(
  a?: React.CSSProperties,
  b?: React.CSSProperties
): boolean {
  if (a === b) return true
  if (!a || !b) return false
  const keysA = Object.keys(a) as (keyof React.CSSProperties)[]
  const keysB = Object.keys(b) as (keyof React.CSSProperties)[]
  if (keysA.length !== keysB.length) return false
  for (const key of keysA) {
    if (a[key] !== b[key]) return false
  }
  return true
}

export const RichContent = React.memo(
  function RichContent({
    html,
    className,
    style,
    deferOffscreenMath = false,
  }: {
    html: string
    className?: string
    style?: React.CSSProperties
    deferOffscreenMath?: boolean
  }) {
    const rootRef = useRef<HTMLDivElement | null>(null)
    const [zoomedImage, setZoomedImage] = useState<{
      src: string
      alt: string
    } | null>(null)
    const isTipTap = useMemo(() => TIPTAP_HTML_PATTERN.test(html), [html])
    const segments = useMemo(() => parseRichContentSegments(html), [html])

    const handleContentClick = (event: React.MouseEvent<HTMLDivElement>) => {
      const target = event.target
      if (!(target instanceof HTMLImageElement)) return
      const src = target.getAttribute("src") || target.currentSrc || ""
      if (!src) return
      if (target.closest("label, button, a")) return
      event.stopPropagation()
      setZoomedImage({
        src,
        alt: target.getAttribute("alt")?.trim() || "Enlarged diagram",
      })
    }

    useLayoutEffect(() => {
      if (!isTipTap) return
      const root = rootRef.current
      if (!root) return

      const renderMath = () => {
        const mathNodes = root.querySelectorAll<HTMLElement>(
          "[data-math-inline], [data-math-block]"
        )
        for (const element of mathNodes) {
          const tex = element.getAttribute("data-tex") ?? ""
          element.innerHTML = renderTex(
            tex,
            element.hasAttribute("data-math-block")
          )
        }
        enhanceLegacyMath(root)
      }

      if (deferOffscreenMath) return observeMath(root, renderMath)
      renderMath()
    }, [html, isTipTap, deferOffscreenMath])

    const zoomModal = zoomedImage ? (
      <div
        className="contents"
        onClick={(event) => event.stopPropagation()}
      >
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setZoomedImage(null)
          }}
        >
          <DialogContent
            showCloseButton={false}
            className="w-fit max-w-[96vw] gap-0 overflow-visible border-0 bg-transparent p-0 shadow-none ring-0 backdrop-blur-none sm:max-w-[96vw]"
          >
            <DialogTitle className="sr-only">{zoomedImage.alt}</DialogTitle>
            <div className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={zoomedImage.src}
                alt={zoomedImage.alt}
                className="block h-auto max-h-[88vh] w-auto max-w-[92vw] rounded-xl bg-background object-contain p-2"
              />
              <DialogClose
                render={
                  <Button
                    type="button"
                    variant="secondary"
                    size="icon-sm"
                    aria-label="Close zoomed diagram"
                    className="absolute top-2 right-2 size-9 rounded-full border border-border bg-background/95 text-foreground shadow-md hover:bg-muted sm:size-8"
                  />
                }
              >
                <XIcon aria-hidden="true" />
                <span className="sr-only">Close</span>
              </DialogClose>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    ) : null

    if (segments.length === 1 && segments[0].type === "html") {
      return (
        <>
          <div
            ref={rootRef}
            style={style}
            className={cn("rich-text", className)}
            onClick={handleContentClick}
            // TipTap HTML is sanitized by Tiptap's schema on the way in;
            // Markdown/plain text is parsed and sanitized by DOMPurify above.
            dangerouslySetInnerHTML={{ __html: segments[0].html }}
          />
          {zoomModal}
        </>
      )
    }

    return (
      <>
        <div
          ref={rootRef}
          style={style}
          className={cn("rich-text", className)}
          onClick={handleContentClick}
        >
          {segments.map((segment, index) => {
            if (segment.type === "mermaid") {
              return <MermaidDiagram key={index} code={segment.code} />
            }
            if (segment.type === "svg") {
              return (
                <figure
                  key={index}
                  className="my-3 max-w-full overflow-x-auto rounded-xl border border-border bg-card p-3 text-foreground [&_svg]:mx-auto [&_svg]:h-auto [&_svg]:max-w-full"
                  dangerouslySetInnerHTML={{ __html: segment.svg }}
                />
              )
            }
            return (
              <div
                key={index}
                className="contents"
                dangerouslySetInnerHTML={{ __html: segment.html }}
              />
            )
          })}
        </div>
        {zoomModal}
      </>
    )
  },
  (prev, next) =>
    prev.html === next.html &&
    prev.className === next.className &&
    prev.deferOffscreenMath === next.deferOffscreenMath &&
    areStylesEqual(prev.style, next.style)
)
