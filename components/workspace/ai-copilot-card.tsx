"use client"

import { useState } from "react"
import Image from "next/image"
import {
  CheckIcon,
  CopyIcon,
  ExternalLinkIcon,
  RotateCcwIcon,
  SparklesIcon,
} from "lucide-react"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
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
        message: "Ready to paste into your connected MCP assistant.",
      })
      window.setTimeout(() => setCopiedPrompt(false), 1800)
      return
    }
    setFeedback({
      label: "Clipboard unavailable",
      message:
        "Browser clipboard permission was blocked. Select and copy the prompt text directly.",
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
        ? "Clipboard permission was blocked. Copy the prompt above manually before pasting in Gemini."
        : popupBlocked
          ? "Prompt copied to clipboard, but the new Gemini tab was blocked."
          : assistant.launchHint,
      fallbackHref: popupBlocked ? assistant.launchUrl : undefined,
      isError: !copiedOk || popupBlocked,
    })
  }

  return (
    <Card id={id} className="border-border/80 bg-card shadow-xs">
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 border-b border-border/70 pb-4">
        <div className="min-w-0">
          <CardTitle className="flex items-center gap-2 font-heading text-base font-semibold">
            <SparklesIcon
              className="size-4 text-brand-violet-ink"
              aria-hidden="true"
            />
            <span>AI Co-Pilot Studio</span>
          </CardTitle>
          <CardDescription>
            {examTitle
              ? `Exam-aware MCP workflows grounded in ${examTitle}`
              : `Study workflows grounded in ${workspaceName}`}
          </CardDescription>
        </div>

        <OpenAiConnectionsTrigger
          workspaceSlug={workspaceSlug}
          activeConnections={mcpActiveConnections}
          variant="link"
        />
      </CardHeader>

      <CardContent className="space-y-4 pt-4">
        {/* 4 exam-aware workflow tabs */}
        <div
          role="tablist"
          aria-label="AI Co-Pilot workflows"
          className="grid grid-cols-2 gap-1.5 sm:grid-cols-4"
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
                  "min-h-9 rounded-lg border px-2.5 py-1.5 text-center text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none",
                  isSelected
                    ? "border-brand-violet-line bg-brand-violet-soft text-brand-violet-ink shadow-xs"
                    : "border-border/70 bg-surface-inset/50 text-muted-foreground hover:bg-muted hover:text-foreground"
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
                className="h-7 gap-1 px-2 text-xs text-muted-foreground"
              >
                <RotateCcwIcon className="size-3" aria-hidden="true" />
                <span>Reset</span>
              </Button>
            ) : null}
          </div>

          <Textarea
            aria-label="AI Co-Pilot prompt"
            rows={4}
            value={currentPrompt}
            onChange={(event) => {
              const value = event.target.value
              setDrafts((current) => ({ ...current, [draftKey]: value }))
            }}
            className="resize-y border-border/80 bg-surface-inset/60 font-mono text-xs leading-relaxed"
          />
        </div>

        {/* Action bar reusing canonical assistant onboarding descriptors */}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => void handleCopyPrompt()}
            className="min-h-9 gap-1.5 motion-reduce:transition-none"
          >
            {copiedPrompt ? (
              <CheckIcon className="size-3.5 text-success-ink" aria-hidden="true" />
            ) : (
              <CopyIcon className="size-3.5" aria-hidden="true" />
            )}
            <span>{copiedPrompt ? "Copied prompt" : "Copy prompt"}</span>
          </Button>

          {assistants.map((assistant) => (
            <Button
              key={assistant.id}
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void handleLaunchAssistant(assistant)}
              className="min-h-9 gap-1.5 motion-reduce:transition-none"
            >
              <Image
                src={assistant.logoPath}
                alt=""
                width={14}
                height={14}
                className={cn("size-3.5 shrink-0", assistant.logoClassName)}
              />
              <span>Open in {assistant.name}</span>
              <ExternalLinkIcon
                className="size-3 text-muted-foreground"
                aria-hidden="true"
              />
            </Button>
          ))}
        </div>

        {feedback ? (
          <div
            role="status"
            className={cn(
              "flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs",
              feedback.isError
                ? "border-destructive/30 bg-destructive/10 text-destructive"
                : "border-border bg-muted/50 text-muted-foreground"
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
                  "h-7 gap-1 px-2 text-xs"
                )}
              >
                <span>Open {feedback.label}</span>
                <ExternalLinkIcon className="size-3" aria-hidden="true" />
              </a>
            ) : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  )
}
