"use client"

import { useEffect, useRef, useState } from "react"
import { CheckIcon, CopyIcon } from "lucide-react"

import { formatShortQuestionId } from "@/lib/tools/mock-tests/question-id-search"
import { cn } from "@/lib/utils"

type QuestionIdCopyButtonProps = {
  questionId: string
  className?: string
}

export function QuestionIdCopyButton({
  questionId,
  className,
}: QuestionIdCopyButtonProps) {
  const [copied, setCopied] = useState(false)
  const resetTimerRef = useRef<number | null>(null)
  const shortId = formatShortQuestionId(questionId)

  useEffect(() => {
    return () => {
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current)
      }
    }
  }, [])

  const handleCopy = async (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation()
    event.preventDefault()

    let didCopy = false
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(questionId)
        didCopy = true
      } catch {
        didCopy = false
      }
    }

    if (!didCopy && typeof document !== "undefined") {
      try {
        const input = document.createElement("textarea")
        input.value = questionId
        input.setAttribute("readonly", "")
        input.style.position = "fixed"
        input.style.opacity = "0"
        document.body.appendChild(input)
        input.select()
        didCopy = document.execCommand("copy")
        document.body.removeChild(input)
      } catch {
        didCopy = false
      }
    }

    if (!didCopy) return

    setCopied(true)
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current)
    }
    resetTimerRef.current = window.setTimeout(() => {
      setCopied(false)
      resetTimerRef.current = null
    }, 1500)
  }

  return (
    <button
      type="button"
      data-question-id-copy={shortId}
      onClick={handleCopy}
      title="Copy question ID (paste in AI chat to fix or discuss)"
      aria-label={
        copied
          ? `Copied question ID ${shortId}`
          : `Copy question ID ${shortId}`
      }
      className={cn(
        "inline-flex cursor-pointer items-center gap-1 rounded-md border border-border/60 bg-muted/40 px-2 py-0.5 font-mono text-[11px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        copied &&
          "border-success-line bg-success-soft text-success-ink hover:bg-success-soft hover:text-success-ink",
        className
      )}
    >
      {copied ? (
        <>
          <CheckIcon className="size-3 shrink-0" aria-hidden="true" />
          <span>Copied</span>
        </>
      ) : (
        <>
          <CopyIcon className="size-3 shrink-0" aria-hidden="true" />
          <span>ID: {shortId}</span>
        </>
      )}
    </button>
  )
}
