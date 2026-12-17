"use client"

import { useState } from "react"
import Image from "next/image"
import { CheckIcon, CopyIcon, RotateCcwIcon, SparklesIcon } from "lucide-react"
import { Button, buttonVariants } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import {
  getAssistantPromptLaunchDescriptors,
  type AssistantId,
  type AssistantPromptLaunchDescriptor,
} from "@/lib/mcp/oauth/assistant-onboarding"
import { cn } from "@/lib/utils"
import type {
  CockpitCopilotWorkflow,
  CockpitCopilotWorkflowId,
} from "@/lib/workspaces/workspace-home-cockpit"
import { OpenAiConnectionsTrigger } from "./workspace-cockpit-header"

type HandoffFeedback = {
  assistantId?: AssistantId
  label: string
  message: string
  fallbackHref?: string
  isError?: boolean
}

export function AiCopilotCard({
  id,
  workspaceName,
  workspaceSlug,
  scopeKey,
  examTitle,
  mcpActiveConnections,
  workflows,
  activeWorkflowId,
  onWorkflowChange,
  initialDrafts,
}: {
  id?: string
  workspaceName: string
  workspaceSlug: string
  scopeKey: string
  examTitle: string | null
  mcpActiveConnections: number
  workflows: readonly CockpitCopilotWorkflow[]
  activeWorkflowId: CockpitCopilotWorkflowId
  onWorkflowChange: (workflowId: CockpitCopilotWorkflowId) => void
  initialDrafts?: Record<string, string>
}) {
  const [drafts, setDrafts] = useState<Record<string, string>>(
    initialDrafts ?? {}
  )
  const [copiedPrompt, setCopiedPrompt] = useState(false)
  const [feedback, setFeedback] = useState<HandoffFeedback | null>(null)

  const activeWorkflow =
    workflows.find((item) => item.id === activeWorkflowId) ?? workflows[0]

  if (!activeWorkflow) return null

  const draftKey = `${scopeKey}:${activeWorkflow.id}`
  const currentPrompt = drafts[draftKey] ?? activeWorkflow.prompt
  const isEdited = currentPrompt !== activeWorkflow.prompt
  const assistants = getAssistantPromptLaunchDescriptors(currentPrompt)

  async function tryCopyText(text: string): Promise<boolean> {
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

  async function handleCopyPrompt() {
    const copiedOk = await tryCopyText(currentPrompt)
    if (copiedOk) {
      setCopiedPrompt(true)
      setFeedback({
        label: "Prompt copied",
        message: "Copied to clipboard. Paste it into your connected assistant.",
      })
      window.setTimeout(() => setCopiedPrompt(false), 1800)
      return
    }
    setFeedback({
      label: "Clipboard unavailable",
      message:
        "Clipboard access was blocked. Select and copy the study brief text manually.",
      isError: true,
    })
  }

  async function handleLaunchAssistant(
    assistant: AssistantPromptLaunchDescriptor
  ) {
    if (assistant.launchMethod === "url-prefill") {
      const opened = window.open(
        assistant.launchUrl,
        "_blank",
        "noopener,noreferrer"
      )
      const popupBlocked = !opened || opened.closed
      setFeedback({
        assistantId: assistant.id,
        label: assistant.name,
        message: popupBlocked
          ? `Popup blocked for ${assistant.name}. Open manually below.`
          : assistant.launchHint,
        fallbackHref: popupBlocked ? assistant.launchUrl : undefined,
        isError: popupBlocked,
      })
      return
    }

    // Gemini ignores ?q= query params: copy first while document holds user gesture focus.
    const copiedOk = await tryCopyText(currentPrompt)
    const opened = window.open(
      assistant.launchUrl,
      "_blank",
      "noopener,noreferrer"
    )
    const popupBlocked = !opened || opened.closed
    setFeedback({
      assistantId: assistant.id,
      label: assistant.name,
      message: !copiedOk
        ? "Clipboard permission was blocked. Copy the brief above manually before pasting in Gemini."
        : popupBlocked
          ? "Brief copied to clipboard, but the new Gemini tab was blocked."
          : assistant.launchHint,
      fallbackHref: popupBlocked ? assistant.launchUrl : undefined,
      isError: !copiedOk || popupBlocked,
    })
  }

  return (
    <section
      id={id}
      aria-labelledby="ai-assistant-heading"
      className="overflow-hidden rounded-2xl border border-border bg-card"
    >
      <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
        <div className="min-w-0 flex-1">
          <h2
            id="ai-assistant-heading"
            className="flex items-center gap-2 font-heading text-base font-semibold text-foreground"
          >
            <SparklesIcon
              className="size-4 text-brand-violet-ink"
              aria-hidden="true"
            />
            <span>AI Study Assistant</span>
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {examTitle
              ? `Ready-to-run study workflows grounded in ${examTitle}`
              : `Study workflows grounded in ${workspaceName}`}
          </p>
        </div>

        <OpenAiConnectionsTrigger
          workspaceSlug={workspaceSlug}
          activeConnections={mcpActiveConnections}
          variant="link"
        />
      </div>

      <div className="space-y-4 p-5">
        {/* Clean segmented workflow picker */}
        <div
          role="tablist"
          aria-label="Study assistant workflows"
          className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-muted/40 p-1 sm:grid-cols-4"
        >
          {workflows.map((workflow) => {
            const isSelected = workflow.id === activeWorkflow.id
            return (
              <button
                key={workflow.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => {
                  onWorkflowChange(workflow.id)
                  setFeedback(null)
                }}
                className={cn(
                  "min-h-9 rounded-lg px-2.5 py-1.5 text-center text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none",
                  isSelected
                    ? "border border-border bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {workflow.label}
              </button>
            )
          })}
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              {activeWorkflow.description}
            </p>
            {isEdited ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setDrafts((current) => {
                    const next = { ...current }
                    delete next[draftKey]
                    return next
                  })
                  setFeedback(null)
                }}
                className="h-7 gap-1 rounded-full px-2.5 text-xs text-muted-foreground"
              >
                <RotateCcwIcon className="size-3" aria-hidden="true" />
                <span>Reset</span>
              </Button>
            ) : null}
          </div>

          <Textarea
            aria-label="AI study prompt"
            rows={5}
            value={currentPrompt}
            onChange={(event) => {
              const value = event.target.value
              setDrafts((current) => ({ ...current, [draftKey]: value }))
            }}
            className="min-h-28 resize-y rounded-lg border-border bg-muted/25 p-3 text-xs leading-relaxed text-foreground"
          />
        </div>

        {/* Single primary Copy CTA + compact assistant pills */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-0.5">
          <Button
            type="button"
            size="sm"
            onClick={() => void handleCopyPrompt()}
            className="min-h-9 gap-1.5 rounded-full motion-reduce:transition-none"
          >
            {copiedPrompt ? (
              <CheckIcon className="size-3.5" aria-hidden="true" />
            ) : (
              <CopyIcon className="size-3.5" aria-hidden="true" />
            )}
            <span>{copiedPrompt ? "Copied" : "Copy prompt"}</span>
          </Button>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="hidden text-xs text-muted-foreground sm:inline">
              Open in
            </span>
            {assistants.map((assistant) => (
              <Button
                key={assistant.id}
                type="button"
                variant="outline"
                size="sm"
                aria-label={`Open in ${assistant.name}`}
                onClick={() => void handleLaunchAssistant(assistant)}
                className="min-h-9 gap-1.5 rounded-full px-3 text-xs motion-reduce:transition-none"
              >
                <Image
                  src={assistant.logoPath}
                  alt=""
                  width={14}
                  height={14}
                  className={cn("size-3.5 shrink-0", assistant.logoClassName)}
                />
                <span>{assistant.name}</span>
              </Button>
            ))}
          </div>
        </div>

        {feedback ? (
          <div
            role="status"
            className={cn(
              "flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs",
              feedback.isError
                ? "border-destructive/30 bg-destructive/10 text-destructive"
                : "border-border bg-muted/40 text-muted-foreground"
            )}
          >
            <span>{feedback.message}</span>
            {feedback.fallbackHref ? (
              <a
                href={feedback.fallbackHref}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                  "h-7 rounded-full px-2.5 text-xs"
                )}
              >
                Open {feedback.label}
              </a>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  )
}
