"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import Image from "next/image"
import { CheckIcon, CopyIcon } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import {
  buildAttemptReviewLinks,
  buildAttemptReviewPrompt,
  type AttemptReviewPromptInput,
} from "@/lib/tools/mock-tests/ai-review-prompt"

const iconButtonClassName =
  "inline-flex size-10 min-h-10 min-w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-background text-foreground transition-colors outline-none hover:bg-muted focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30"

export type AnalysisAiPromptBarProps = AttemptReviewPromptInput & {
  variant?: "standalone" | "embedded"
}

export function AnalysisAiPromptBar({
  attemptId,
  assessmentId,
  assessmentTitle,
  takeNumber,
  variant = "standalone",
}: AnalysisAiPromptBarProps) {
  const isEmbedded = variant === "embedded"
  const [copied, setCopied] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const copiedTimerRef = useRef<number | null>(null)
  const noticeTimerRef = useRef<number | null>(null)

  const prompt = useMemo(
    () =>
      buildAttemptReviewPrompt({
        attemptId,
        assessmentId,
        assessmentTitle,
        takeNumber,
      }),
    [attemptId, assessmentId, assessmentTitle, takeNumber]
  )
  const links = useMemo(() => buildAttemptReviewLinks(prompt), [prompt])

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current)
      }
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current)
      }
    }
  }, [])

  function showNotice(message: string) {
    setNotice(message)
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current)
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setNotice(null)
    }, 3500)
  }

  async function writeToClipboard(text: string): Promise<boolean> {
    try {
      if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
        return false
      }
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      return false
    }
  }

  async function handleCopy() {
    const ok = await writeToClipboard(prompt)
    if (ok) {
      setCopied(true)
      setNotice(null)
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current)
      }
      copiedTimerRef.current = window.setTimeout(() => {
        setCopied(false)
      }, 2000)
    } else {
      const msg = "Couldn't copy automatically — please try again."
      showNotice(msg)
      toast.error(msg)
    }
  }

  async function handleGemini() {
    const ok = await writeToClipboard(prompt)
    if (ok) {
      const msg = "Copied — paste into Gemini"
      showNotice(msg)
      toast.success(msg)
    } else {
      const msg = "Couldn't copy automatically — use Copy prompt first"
      showNotice(msg)
      toast.error(msg)
    }
    if (typeof window !== "undefined") {
      window.open(links.gemini, "_blank", "noopener,noreferrer")
    }
  }

  const Wrapper = isEmbedded ? "div" : "section"

  return (
    <Wrapper
      aria-label="Review this attempt with AI"
      role={isEmbedded ? "region" : undefined}
      className={cn(
        "relative overflow-hidden",
        isEmbedded
          ? "border-t border-border bg-muted/20"
          : "rounded-2xl border border-border bg-card shadow-2xs"
      )}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-45 [background-image:linear-gradient(to_right,color-mix(in_srgb,var(--border)_45%,transparent)_1px,transparent_1px),linear-gradient(to_bottom,color-mix(in_srgb,var(--border)_45%,transparent)_1px,transparent_1px)] [background-size:24px_24px] [mask-image:linear-gradient(to_right,black,transparent_65%)]"
      />
      <div
        className={cn(
          "relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between",
          isEmbedded ? "px-5 py-4 sm:px-6" : "px-4 py-3.5 sm:px-5"
        )}
      >
        <TooltipProvider delay={150}>
          <div className="flex flex-wrap items-center gap-1.5">
            <Tooltip>
              <TooltipTrigger
                render={
                  <a
                    href={links.claude}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Review in Claude"
                    className={iconButtonClassName}
                  >
                    <Image
                      src="/brand/assistants/claude.svg"
                      alt=""
                      width={18}
                      height={18}
                      className="size-[18px] shrink-0"
                    />
                  </a>
                }
              />
              <TooltipContent side="top">Claude</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger
                render={
                  <a
                    href={links.chatgpt}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Review in ChatGPT"
                    className={iconButtonClassName}
                  >
                    <Image
                      src="/brand/assistants/chatgpt.svg"
                      alt=""
                      width={18}
                      height={18}
                      className="size-[18px] shrink-0 dark:invert"
                    />
                  </a>
                }
              />
              <TooltipContent side="top">ChatGPT</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    onClick={handleGemini}
                    aria-label="Review in Gemini"
                    className={iconButtonClassName}
                  >
                    <Image
                      src="/brand/assistants/gemini.svg"
                      alt=""
                      width={18}
                      height={18}
                      className="size-[18px] shrink-0"
                    />
                  </button>
                }
              />
              <TooltipContent side="top">
                Gemini — copies prompt &amp; opens
              </TooltipContent>
            </Tooltip>
          </div>
        </TooltipProvider>

        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-foreground">
            Review this attempt with AI
          </p>
          <p className="text-xs text-muted-foreground sm:truncate">
            Pre-filled with this attempt ID &amp; take — works with Character Arc
            plugin in your AI app.
          </p>
          {notice ? (
            <p
              role="status"
              aria-live="polite"
              className="mt-1 text-xs font-medium text-foreground"
            >
              {notice}
            </p>
          ) : null}
        </div>

        <Button
          type="button"
          onClick={handleCopy}
          className="min-h-10 shrink-0 gap-1.5 bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
        >
          {copied ? (
            <>
              <CheckIcon className="size-3.5 shrink-0" aria-hidden="true" />
              Copied
            </>
          ) : (
            <>
              <CopyIcon className="size-3.5 shrink-0" aria-hidden="true" />
              Copy prompt
            </>
          )}
        </Button>
      </div>
    </Wrapper>
  )
}
