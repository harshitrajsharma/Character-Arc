"use client"

import React, { useLayoutEffect, useRef } from "react"

import { cn } from "@/lib/utils"
import {
  legacyMathToHtml,
  renderTex,
} from "@/components/tools/mock-tests/editor/legacy-math"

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
        "code, pre, script, style, [data-math-inline], [data-math-block]"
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

    useLayoutEffect(() => {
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
    }, [html, deferOffscreenMath])

    return (
      <div
        ref={rootRef}
        style={style}
        className={cn("rich-text", className)}
        // Author-authored HTML is trusted: it is produced by the rich editor
        // and sanitized by Tiptap's schema on the way in.
        dangerouslySetInnerHTML={{ __html: html }}
      />
    )
  },
  (prev, next) =>
    prev.html === next.html &&
    prev.className === next.className &&
    prev.deferOffscreenMath === next.deferOffscreenMath &&
    areStylesEqual(prev.style, next.style)
)
