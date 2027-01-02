"use client"

import { useState } from "react"
import Image from "next/image"
import {
  ArrowUpRightIcon,
  CheckIcon,
  CopyIcon,
  SearchIcon,
} from "lucide-react"

export const ASK_AI_PROMPT =
  "Read https://www.characterarc.xyz/llms.txt and explain in simple words what Character Arc is, how I can use it for my competitive exam prep just by chatting with you (without manually managing an app), and how to get started."

const encodedPrompt = encodeURIComponent(ASK_AI_PROMPT)

export const ASK_AI_LINKS = {
  chatgpt: `https://chatgpt.com/?q=${encodedPrompt}`,
  claude: `https://claude.ai/new?q=${encodedPrompt}`,
  perplexity: `https://www.perplexity.ai/search?q=${encodedPrompt}`,
  gemini: "https://gemini.google.com/app",
} as const

const pillClassName =
  "inline-flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium whitespace-nowrap text-foreground transition outline-none hover:border-brand-neon-line/70 hover:bg-muted/60 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 sm:text-sm sm:min-h-10 sm:px-3.5"

export function LandingAskAi() {
  const [geminiNotice, setGeminiNotice] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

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

  async function handleAskGemini() {
    const ok = await writeToClipboard(ASK_AI_PROMPT)
    setGeminiNotice(
      ok
        ? "Prompt copied — paste into Gemini"
        : "Couldn't copy automatically — copy the prompt from /llms.txt and paste into Gemini"
    )
    if (typeof window !== "undefined") {
      window.open(ASK_AI_LINKS.gemini, "_blank", "noopener,noreferrer")
    }
  }

  async function handleCopyPrompt() {
    const ok = await writeToClipboard(ASK_AI_PROMPT)
    if (ok) {
      setCopied(true)
      setGeminiNotice(null)
      window.setTimeout(() => setCopied(false), 2000)
    } else {
      setGeminiNotice(
        "Couldn't copy automatically — select the text from /llms.txt instead"
      )
    }
  }

  return (
    <div
      id="ask-ai"
      className="mx-auto mt-6 w-full max-w-4xl scroll-mt-24 text-center sm:mt-8"
    >
      <p className="px-2 text-xs font-medium text-balance text-muted-foreground sm:text-sm">
        Not sure how it fits your exam? Ask the AI app you already use
      </p>

      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        <a
          href={ASK_AI_LINKS.chatgpt}
          target="_blank"
          rel="noopener noreferrer"
          className={pillClassName}
        >
          <Image
            src="/brand/assistants/chatgpt.svg"
            alt=""
            width={16}
            height={16}
            className="size-4 shrink-0 dark:invert"
          />
          ChatGPT
          <ArrowUpRightIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
        </a>

        <a
          href={ASK_AI_LINKS.claude}
          target="_blank"
          rel="noopener noreferrer"
          className={pillClassName}
        >
          <Image
            src="/brand/assistants/claude.svg"
            alt=""
            width={16}
            height={16}
            className="size-4 shrink-0"
          />
          Claude
          <ArrowUpRightIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
        </a>

        <a
          href={ASK_AI_LINKS.perplexity}
          target="_blank"
          rel="noopener noreferrer"
          className={pillClassName}
        >
          <SearchIcon className="size-4 shrink-0" aria-hidden="true" />
          Perplexity
          <ArrowUpRightIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
        </a>

        <button
          type="button"
          onClick={handleAskGemini}
          className={pillClassName}
        >
          <Image
            src="/brand/assistants/gemini.svg"
            alt=""
            width={16}
            height={16}
            className="size-4 shrink-0"
          />
          Gemini
          <ArrowUpRightIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={handleCopyPrompt}
          className={pillClassName}
        >
          {copied ? (
            <>
              <CheckIcon className="size-4 shrink-0 text-success-ink" aria-hidden="true" />
              Copied
            </>
          ) : (
            <>
              <CopyIcon className="size-4 shrink-0" aria-hidden="true" />
              Copy prompt
            </>
          )}
        </button>
      </div>

      {geminiNotice ? (
        <p
          role="status"
          aria-live="polite"
          className="mt-3 text-xs font-medium text-brand-neon-ink"
        >
          {geminiNotice}
        </p>
      ) : null}
    </div>
  )
}
