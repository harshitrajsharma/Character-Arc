"use client"

import { useEffect, useId, useRef, useState } from "react"
import DOMPurify from "isomorphic-dompurify"
import { useTheme } from "next-themes"

import { cn } from "@/lib/utils"
import { DOMPURIFY_CONFIG } from "@/components/tools/mock-tests/editor/rich-content"

type RenderState =
  | { key: string; status: "ready"; svg: string }
  | { key: string; status: "error" }

export function MermaidDiagram({
  code,
  className,
}: {
  code: string
  className?: string
}) {
  const { resolvedTheme } = useTheme()
  const rawId = useId()
  const containerRef = useRef<HTMLDivElement | null>(null)
  const renderSeqRef = useRef(0)
  const [classDark, setClassDark] = useState<boolean>(() =>
    typeof document !== "undefined"
      ? document.documentElement.classList.contains("dark")
      : false
  )
  const [forcedLight, setForcedLight] = useState<boolean | null>(null)
  const [result, setResult] = useState<RenderState | null>(null)

  useEffect(() => {
    if (
      typeof document === "undefined" ||
      typeof MutationObserver === "undefined"
    ) {
      return
    }
    const root = document.documentElement
    const observer = new MutationObserver(() => {
      const next = root.classList.contains("dark")
      setClassDark((prev) => (prev === next ? prev : next))
    })
    observer.observe(root, { attributes: true, attributeFilter: ["class"] })
    return () => observer.disconnect()
  }, [])

  const isDark =
    forcedLight === true
      ? false
      : resolvedTheme === "dark"
        ? true
        : resolvedTheme === "light"
          ? false
          : classDark
  const renderKey = `${isDark ? "dark" : "light"}:${code}`

  useEffect(() => {
    let cancelled = false
    const detectedForcedLight = Boolean(
      containerRef.current?.closest('.cbt-exam-root, [data-cbt-theme="light"]')
    )
    const effectiveDark = detectedForcedLight
      ? false
      : resolvedTheme === "dark"
        ? true
        : resolvedTheme === "light"
          ? false
          : classDark
    const targetKey = `${effectiveDark ? "dark" : "light"}:${code}`
    const safeBaseId = rawId.replace(/[^a-zA-Z0-9_-]/g, "") || "diagram"
    const diagramId = `ca-mermaid-${safeBaseId}-${++renderSeqRef.current}`

    async function renderDiagram() {
      const trimmed = code.trim()
      if (!trimmed) {
        if (!cancelled) {
          setForcedLight((prev) =>
            prev === detectedForcedLight ? prev : detectedForcedLight
          )
          setResult({ key: targetKey, status: "error" })
        }
        return
      }

      try {
        const mermaid = (await import("mermaid")).default
        if (cancelled) return

        mermaid.initialize({
          startOnLoad: false,
          securityLevel: "strict",
          theme: effectiveDark ? "dark" : "default",
          fontFamily: "inherit",
        })

        const { svg } = await mermaid.render(diagramId, trimmed)
        const sanitized = DOMPurify.sanitize(svg, DOMPURIFY_CONFIG)
        if (!cancelled) {
          setForcedLight((prev) =>
            prev === detectedForcedLight ? prev : detectedForcedLight
          )
          setResult(
            sanitized.trim()
              ? { key: targetKey, status: "ready", svg: sanitized }
              : { key: targetKey, status: "error" }
          )
        }
      } catch {
        document.getElementById(`d${diagramId}`)?.remove()
        if (!cancelled) {
          setForcedLight((prev) =>
            prev === detectedForcedLight ? prev : detectedForcedLight
          )
          setResult({ key: targetKey, status: "error" })
        }
      }
    }

    void renderDiagram()

    return () => {
      cancelled = true
    }
  }, [code, resolvedTheme, classDark, rawId])

  if (!result || result.key !== renderKey) {
    return (
      <div
        ref={containerRef}
        aria-label="Loading diagram"
        className={cn(
          "my-3 h-28 w-full animate-pulse rounded-xl bg-muted/50",
          className
        )}
      />
    )
  }

  if (result.status === "error") {
    return (
      <div
        ref={containerRef}
        role="region"
        aria-label="Diagram syntax error"
        className={cn(
          "my-3 max-w-full overflow-x-auto rounded-xl border border-border bg-muted/40 p-3",
          className
        )}
      >
        <p className="mb-1.5 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
          Diagram syntax error
        </p>
        <pre className="m-0 overflow-x-auto border-0 bg-transparent p-0 text-xs text-muted-foreground">
          <code className="border-0 bg-transparent p-0 text-inherit">
            {code}
          </code>
        </pre>
      </div>
    )
  }

  return (
    <div
      ref={containerRef}
      data-mermaid-diagram="ready"
      className={cn(
        "my-3 max-w-full overflow-x-auto rounded-xl border border-border bg-card p-3 [&_svg]:mx-auto [&_svg]:h-auto [&_svg]:max-w-none",
        className
      )}
      dangerouslySetInnerHTML={{ __html: result.svg }}
    />
  )
}
