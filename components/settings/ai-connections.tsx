"use client"

import { useState } from "react"
import Image from "next/image"
import {
  AlertCircleIcon,
  ArrowUpRightIcon,
  BarChart3Icon,
  BookOpenIcon,
  CheckIcon,
  ChevronDownIcon,
  ClipboardCheckIcon,
  ClipboardListIcon,
  CopyIcon,
  ExternalLinkIcon,
  FileCheck2Icon,
  TerminalIcon,
} from "lucide-react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import {
  buildAssistantConnectionPrompt,
  getAssistantLaunchDescriptors,
  getStarterWorkflowPrompts,
  resolveCanonicalMcpEndpoint,
  type AssistantId,
  type AssistantLaunchDescriptor,
  type PromptVariant,
  type StarterWorkflowDescriptor,
  type StarterWorkflowId,
} from "@/lib/mcp/oauth/assistant-onboarding"
import { cn } from "@/lib/utils"
import {
  McpOAuthConnections,
  useMcpOAuthConnections,
} from "./mcp-oauth-connections"

type HandoffState = {
  variant: PromptVariant
  label: string
  prompt: string
  href?: string
  clipboardStatus: "idle" | "copied" | "failed"
  popupBlocked: boolean
  hint: string
}

export function AiConnections({
  workspaceId,
  workspaceName,
  viewerKey,
  endpoint,
  copied,
  onCopy,
  onDeveloper,
  active,
}: {
  workspaceId: string
  workspaceName: string
  viewerKey: string
  endpoint: string
  copied: boolean
  onCopy: (value: string, label: string) => void
  onDeveloper: () => void
  active: boolean
}) {
  const query = useMcpOAuthConnections(workspaceId, viewerKey, active)
  const url = resolveCanonicalMcpEndpoint(query.data?.endpoint ?? endpoint)
  const assistants = getAssistantLaunchDescriptors(url)
  const starterWorkflows = getStarterWorkflowPrompts()
  const universalPrompt = buildAssistantConnectionPrompt("universal", url)

  const [handoff, setHandoff] = useState<HandoffState | null>(null)
  const [promptPreviewOpen, setPromptPreviewOpen] = useState(false)
  const [copiedPromptVariant, setCopiedPromptVariant] =
    useState<PromptVariant | null>(null)
  const [copiedWorkflowId, setCopiedWorkflowId] =
    useState<StarterWorkflowId | null>(null)
  const [expandedWorkflowId, setExpandedWorkflowId] =
    useState<StarterWorkflowId | null>(null)
  const [manualCopyWorkflowId, setManualCopyWorkflowId] =
    useState<StarterWorkflowId | null>(null)

  async function tryWriteClipboard(text: string): Promise<boolean> {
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

  function markCopiedPrompt(variant: PromptVariant) {
    setCopiedPromptVariant(variant)
    window.setTimeout(() => {
      setCopiedPromptVariant((current) =>
        current === variant ? null : current
      )
    }, 1800)
  }

  async function handleCopyStarterWorkflow(
    workflow: StarterWorkflowDescriptor
  ) {
    const ok = await tryWriteClipboard(workflow.prompt)
    if (ok) {
      setManualCopyWorkflowId((current) =>
        current === workflow.id ? null : current
      )
      setCopiedWorkflowId(workflow.id)
      window.setTimeout(() => {
        setCopiedWorkflowId((current) =>
          current === workflow.id ? null : current
        )
      }, 1800)
      return
    }
    setManualCopyWorkflowId(workflow.id)
    setExpandedWorkflowId(workflow.id)
  }

  async function handleCopyPrompt(
    variant: PromptVariant,
    label: string,
    promptText: string,
    href?: string
  ) {
    const ok = await tryWriteClipboard(promptText)
    if (ok) {
      markCopiedPrompt(variant)
      setHandoff((current) =>
        current?.variant === variant
          ? { ...current, clipboardStatus: "copied" }
          : {
              variant,
              label,
              prompt: promptText,
              href,
              clipboardStatus: "copied",
              popupBlocked: false,
              hint: "Connection prompt copied. Paste it into your AI assistant or coding agent.",
            }
      )
      return
    }
    setPromptPreviewOpen(true)
    setHandoff({
      variant,
      label,
      prompt: promptText,
      href,
      clipboardStatus: "failed",
      popupBlocked: false,
      hint: "Clipboard access was blocked. Copy the setup prompt manually below.",
    })
  }

  async function handleConnectAssistant(assistant: AssistantLaunchDescriptor) {
    if (assistant.launchMethod === "url-prefill") {
      const opened = window.open(
        assistant.launchUrl,
        "_blank",
        "noopener,noreferrer"
      )
      const popupBlocked = !opened || opened.closed
      setHandoff({
        variant: assistant.id,
        label: assistant.name,
        prompt: assistant.prompt,
        href: assistant.launchUrl,
        clipboardStatus: "idle",
        popupBlocked,
        hint: popupBlocked
          ? `Your browser blocked opening ${assistant.name} in a new tab.`
          : assistant.launchHint,
      })
      return
    }

    // Gemini ignores ?q= URL parameters: write the prompt to clipboard while
    // this document still has focus, then attempt to open Gemini cleanly.
    const copiedOk = await tryWriteClipboard(assistant.prompt)
    const opened = window.open(
      assistant.launchUrl,
      "_blank",
      "noopener,noreferrer"
    )
    const popupBlocked = !opened || opened.closed
    if (copiedOk) {
      markCopiedPrompt(assistant.id)
    } else {
      setPromptPreviewOpen(true)
    }

    setHandoff({
      variant: assistant.id,
      label: assistant.name,
      prompt: assistant.prompt,
      href: assistant.launchUrl,
      clipboardStatus: copiedOk ? "copied" : "failed",
      popupBlocked,
      hint:
        copiedOk && popupBlocked
          ? "Prompt copied to clipboard, but the new tab was blocked by your browser."
          : copiedOk
            ? assistant.launchHint
            : "Clipboard permission is unavailable. Copy the Gemini prompt manually below, then open Gemini.",
    })
  }

  const activePromptForPreview = handoff?.prompt ?? universalPrompt
  const activePreviewLabel = handoff?.label ?? "Universal setup"

  return (
    <div className="max-w-2xl min-w-0 space-y-6">
      {/* 1. Short introduction */}
      <p className="text-sm leading-relaxed text-muted-foreground">
        Connect your AI assistant to{" "}
        <span className="font-medium text-foreground">{workspaceName}</span>{" "}
        using OAuth 2.1. Opening an assistant launches guided setup—workspace
        access is only granted after you explicitly approve it.
      </p>

      {/* 2. Universal MCP connection URL */}
      <section className="space-y-2" aria-labelledby="connection-url-heading">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2
            id="connection-url-heading"
            className="font-heading text-sm font-semibold"
          >
            MCP Connection URL
          </h2>
          <span className="text-xs text-muted-foreground">
            Streamable HTTP · OAuth 2.1
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-border/70 bg-surface-inset p-3 inset-shadow-recessed">
          <code className="min-w-0 flex-1 basis-48 font-mono text-xs text-foreground wrap-anywhere select-all">
            {url}
          </code>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-10 shrink-0 sm:min-h-9"
            onClick={() => onCopy(url, "Connection URL")}
          >
            {copied ? (
              <CheckIcon data-icon="inline-start" aria-hidden="true" />
            ) : (
              <CopyIcon data-icon="inline-start" aria-hidden="true" />
            )}
            {copied ? "Copied" : "Copy URL"}
          </Button>
        </div>
      </section>

      {!active || query.isPending ? (
        <p role="status" className="text-sm text-muted-foreground">
          Checking connection availability…
        </p>
      ) : !query.isError && !query.data?.enabled ? (
        <section className="space-y-3 rounded-2xl border border-border bg-card/60 p-4 text-sm">
          <h2 className="font-heading font-semibold text-foreground">
            Assistant sign-in is unavailable on this deployment
          </h2>
          <p className="leading-relaxed text-muted-foreground">
            OAuth 2.1 assistant sign-in is not enabled here. Compatible
            developer clients and CLI agents can still connect using a workspace
            API key.
          </p>
          <Button
            type="button"
            variant="outline"
            className="min-h-10 sm:min-h-9"
            onClick={onDeveloper}
          >
            Open Developer settings
          </Button>
        </section>
      ) : null}

      {query.data?.enabled ? (
        <>
          {/* 3. Primary ChatGPT, Claude, and Gemini cards */}
          <section
            aria-labelledby="connect-assistant-heading"
            className="space-y-3"
          >
            <div className="space-y-1">
              <h2
                id="connect-assistant-heading"
                className="font-heading text-sm font-semibold"
              >
                Connect with an assistant
              </h2>
              <p className="text-xs text-muted-foreground">
                Start guided MCP setup in your assistant. Review and send the
                prompt there—Character Arc never shares credentials in launch
                links.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {assistants.map((assistant) => (
                <div
                  key={assistant.id}
                  data-assistant-card={assistant.id}
                  className="flex flex-row items-center justify-between gap-3 rounded-2xl border border-border bg-card/80 p-3.5 shadow-xs transition-colors hover:border-border/90 hover:bg-card sm:flex-col sm:items-stretch sm:p-4"
                >
                  <div className="flex min-w-0 items-center gap-3 sm:flex-col sm:items-start sm:gap-3">
                    <div className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border/70 bg-surface-inset p-2 inset-shadow-recessed">
                      <Image
                        src={assistant.logoPath}
                        alt=""
                        width={24}
                        height={24}
                        className={cn(
                          "size-6 object-contain",
                          assistant.logoClassName
                        )}
                      />
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <h3 className="font-heading text-sm font-semibold text-foreground">
                        {assistant.name}
                      </h3>
                      <p className="text-xs leading-snug text-muted-foreground">
                        {assistant.tagline}
                      </p>
                    </div>
                  </div>

                  <Button
                    type="button"
                    size="sm"
                    className="min-h-10 shrink-0 sm:mt-1 sm:min-h-9 sm:w-full"
                    aria-label={`Connect ${assistant.name}`}
                    onClick={() => void handleConnectAssistant(assistant)}
                  >
                    Connect
                    <ArrowUpRightIcon data-icon="inline-end" aria-hidden="true" />
                  </Button>
                </div>
              ))}
            </div>

            {handoff ? (
              <Alert
                role={
                  handoff.clipboardStatus === "failed" || handoff.popupBlocked
                    ? "alert"
                    : "status"
                }
                variant={
                  handoff.clipboardStatus === "failed" || handoff.popupBlocked
                    ? "destructive"
                    : "default"
                }
                className={cn(
                  handoff.clipboardStatus !== "failed" &&
                    !handoff.popupBlocked &&
                    "border-brand-cyan-line bg-brand-cyan-soft/50 text-foreground"
                )}
              >
                {handoff.clipboardStatus === "failed" || handoff.popupBlocked ? (
                  <AlertCircleIcon aria-hidden="true" />
                ) : (
                  <ClipboardCheckIcon
                    aria-hidden="true"
                    className="text-brand-cyan-ink"
                  />
                )}
                <AlertTitle>
                  {handoff.label} handoff
                </AlertTitle>
                <AlertDescription className="space-y-3">
                  <p>{handoff.hint}</p>
                  <div className="flex flex-wrap gap-2">
                    {handoff.href ? (
                      <a
                        href={handoff.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={cn(
                          buttonVariants({
                            variant: handoff.popupBlocked ? "default" : "outline",
                            size: "sm",
                          }),
                          "min-h-10 sm:min-h-8"
                        )}
                      >
                        Open {handoff.label}
                        <ExternalLinkIcon
                          data-icon="inline-end"
                          aria-hidden="true"
                        />
                      </a>
                    ) : null}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-10 sm:min-h-8"
                      onClick={() =>
                        void handleCopyPrompt(
                          handoff.variant,
                          handoff.label,
                          handoff.prompt,
                          handoff.href
                        )
                      }
                    >
                      {copiedPromptVariant === handoff.variant ? (
                        <CheckIcon data-icon="inline-start" aria-hidden="true" />
                      ) : (
                        <CopyIcon data-icon="inline-start" aria-hidden="true" />
                      )}
                      {copiedPromptVariant === handoff.variant
                        ? "Prompt copied"
                        : `Copy ${handoff.label} prompt`}
                    </Button>
                  </div>
                </AlertDescription>
              </Alert>
            ) : null}
          </section>

          {/* 4. Copy Prompt action for other assistants & coding agents + provider fallbacks */}
          <section
            aria-labelledby="other-assistants-heading"
            className="rounded-2xl border border-border/80 bg-surface-inset p-4 inset-shadow-recessed"
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-start gap-3">
                <div className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-background/70 text-muted-foreground">
                  <TerminalIcon className="size-4" aria-hidden="true" />
                </div>
                <div className="min-w-0 space-y-0.5">
                  <h2
                    id="other-assistants-heading"
                    className="font-heading text-sm font-semibold text-foreground"
                  >
                    Other assistants &amp; coding agents
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Copy a tailored MCP setup prompt for Codex, Claude Code,
                    Gemini CLI, Cursor, or any compatible assistant.
                  </p>
                </div>
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-10 shrink-0 sm:min-h-9"
                onClick={() =>
                  void handleCopyPrompt(
                    "universal",
                    "Other assistant",
                    universalPrompt
                  )
                }
              >
                {copiedPromptVariant === "universal" ? (
                  <CheckIcon data-icon="inline-start" aria-hidden="true" />
                ) : (
                  <CopyIcon data-icon="inline-start" aria-hidden="true" />
                )}
                {copiedPromptVariant === "universal"
                  ? "Copied prompt"
                  : "Copy Prompt"}
              </Button>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2.5 text-xs text-muted-foreground">
              <div className="flex flex-wrap items-center gap-1.5">
                <span>Copy provider prompt:</span>
                {assistants.map((assistant) => (
                  <Button
                    key={assistant.id}
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-8 px-2 text-xs text-foreground hover:bg-background/70 sm:h-7"
                    onClick={() =>
                      void handleCopyPrompt(
                        assistant.id as AssistantId,
                        assistant.name,
                        assistant.prompt,
                        assistant.launchUrl
                      )
                    }
                  >
                    {copiedPromptVariant === assistant.id
                      ? `Copied ${assistant.name}`
                      : assistant.name}
                  </Button>
                ))}
              </div>

              <Collapsible
                open={promptPreviewOpen}
                onOpenChange={setPromptPreviewOpen}
              >
                <CollapsibleTrigger className="inline-flex min-h-8 items-center gap-1 rounded-md px-2 text-xs font-medium text-foreground underline-offset-4 hover:underline sm:min-h-7">
                  <span>{promptPreviewOpen ? "Hide prompt" : "View prompt"}</span>
                  <ChevronDownIcon
                    aria-hidden="true"
                    className={cn(
                      "size-3.5 transition-transform duration-150",
                      promptPreviewOpen && "rotate-180"
                    )}
                  />
                </CollapsibleTrigger>
              </Collapsible>
            </div>

            {promptPreviewOpen ? (
              <div className="mt-3 space-y-1.5">
                <p className="text-[11px] font-medium text-muted-foreground">
                  {activePreviewLabel} prompt preview (select to copy manually)
                </p>
                <pre
                  tabIndex={0}
                  className="max-h-48 overflow-auto rounded-xl border border-border bg-card/80 p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-foreground select-all focus-visible:ring-3 focus-visible:ring-ring/30"
                >
                  {activePromptForPreview}
                </pre>
              </div>
            ) : null}
          </section>
        </>
      ) : null}

      {/* 5. Connected applications and permission management */}
      <McpOAuthConnections
        workspaceId={workspaceId}
        workspaceName={workspaceName}
        query={query}
      />

      {/* 6. Candidate Starter Workflows */}
      {query.data ? (
        <section
          aria-labelledby="starter-workflows-heading"
          className="space-y-3"
        >
          <div className="space-y-1">
            <h2
              id="starter-workflows-heading"
              className="font-heading text-sm font-semibold"
            >
              Starter Workflows
            </h2>
            <p className="text-xs text-muted-foreground">
              Copy a ready-to-run prompt into Claude, ChatGPT, or a CLI coding
              agent once connected to{" "}
              <span className="font-medium text-foreground">
                {workspaceName}
              </span>
              .
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {starterWorkflows.map((workflow) => {
              const workflowTheme = {
                "exam-setup": {
                  icon: BookOpenIcon,
                  iconClass:
                    "border-brand-cyan-line bg-brand-cyan-soft text-brand-cyan-ink",
                },
                "generate-publish-mock": {
                  icon: FileCheck2Icon,
                  iconClass:
                    "border-brand-violet-line bg-brand-violet-soft text-brand-violet-ink",
                },
                "analyze-last-attempt": {
                  icon: BarChart3Icon,
                  iconClass:
                    "border-brand-neon-line bg-brand-neon-soft text-brand-neon-ink",
                },
                "log-external-test": {
                  icon: ClipboardListIcon,
                  iconClass:
                    "border-brand-amber-line bg-brand-amber-soft text-brand-amber-ink",
                },
              }[workflow.id]
              const Icon = workflowTheme.icon
              const isCopied = copiedWorkflowId === workflow.id
              const isExpanded = expandedWorkflowId === workflow.id

              return (
                <div
                  key={workflow.id}
                  data-starter-workflow={workflow.id}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-border bg-card/80 p-4 shadow-xs transition-colors hover:border-border/90 hover:bg-card"
                >
                  <div className="flex items-start gap-3">
                    <div
                      className={cn(
                        "flex size-9 shrink-0 items-center justify-center rounded-xl border",
                        workflowTheme.iconClass
                      )}
                    >
                      <Icon className="size-4" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <h3 className="font-heading text-sm font-semibold leading-snug text-foreground">
                        {workflow.title}
                      </h3>
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        {workflow.summary}
                      </p>
                      <p className="pt-0.5 text-[11px] font-medium text-muted-foreground/85">
                        {workflow.permissionHint}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-2.5">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="min-h-8 px-2 text-xs text-muted-foreground hover:text-foreground"
                      aria-expanded={isExpanded}
                      aria-label={`${isExpanded ? "Hide" : "Preview"} prompt: ${workflow.title}`}
                      onClick={() =>
                        setExpandedWorkflowId((current) =>
                          current === workflow.id ? null : workflow.id
                        )
                      }
                    >
                      {isExpanded ? "Hide prompt" : "Preview"}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-9 sm:min-h-8"
                      aria-label={`Copy prompt: ${workflow.title}`}
                      onClick={() => void handleCopyStarterWorkflow(workflow)}
                    >
                      {isCopied ? (
                        <CheckIcon
                          data-icon="inline-start"
                          aria-hidden="true"
                        />
                      ) : (
                        <CopyIcon
                          data-icon="inline-start"
                          aria-hidden="true"
                        />
                      )}
                      {isCopied ? "Copied" : "Copy prompt"}
                    </Button>
                  </div>
                </div>
              )
            })}
          </div>

          {(() => {
            const expandedWorkflow = expandedWorkflowId
              ? starterWorkflows.find((item) => item.id === expandedWorkflowId)
              : undefined
            if (!expandedWorkflow) return null
            const clipboardBlocked =
              manualCopyWorkflowId === expandedWorkflow.id

            return (
              <div className="space-y-2 rounded-2xl border border-border/80 bg-surface-inset p-3.5 inset-shadow-recessed">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-medium text-foreground">
                    {expandedWorkflow.title} — prompt preview
                  </p>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                    onClick={() => setExpandedWorkflowId(null)}
                  >
                    Hide
                  </Button>
                </div>

                {clipboardBlocked ? (
                  <p role="alert" className="text-xs text-destructive">
                    Clipboard permission is unavailable. Select and copy the
                    prompt manually below.
                  </p>
                ) : null}

                <pre
                  tabIndex={0}
                  className="max-h-56 overflow-auto rounded-xl border border-border bg-card/85 p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-foreground select-all focus-visible:ring-3 focus-visible:ring-ring/30"
                >
                  {expandedWorkflow.prompt}
                </pre>
              </div>
            )
          })()}
        </section>
      ) : null}

      {/* 7. Collapsed manual setup guides */}
      {query.data?.enabled ? (
        <section
          aria-labelledby="connection-guides-heading"
          className="space-y-2.5"
        >
          <div className="space-y-1">
            <h2
              id="connection-guides-heading"
              className="font-heading text-sm font-semibold"
            >
              Manual setup &amp; CLI guides
            </h2>
            <p className="text-xs text-muted-foreground">
              Detailed instructions when connecting manually. Availability
              depends on your assistant plan and account—interoperability
              requires an end-to-end check in each client.
            </p>
          </div>
          <div className="divide-y divide-border rounded-2xl border border-border bg-card/60">
            <details className="p-3.5">
              <summary className="cursor-pointer text-sm font-medium">
                ChatGPT manual connector setup
              </summary>
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                If your account allows custom apps, open ChatGPT&apos;s custom app
                or connector settings, enter the MCP Connection URL above with
                OAuth authentication, and complete the Character Arc sign-in and
                workspace approval prompts.
              </p>
              <a
                className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-foreground underline underline-offset-4"
                href="https://developers.openai.com/apps-sdk/deploy/connect-chatgpt"
                target="_blank"
                rel="noreferrer"
              >
                ChatGPT setup guide
                <ExternalLinkIcon className="size-3" aria-hidden="true" />
              </a>
            </details>

            <details className="p-3.5">
              <summary className="cursor-pointer text-sm font-medium">
                Claude &amp; Claude Code
              </summary>
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                In Claude&apos;s connector settings or Claude Code remote MCP
                config, add the MCP Connection URL above as a Streamable HTTP
                server. Review the workspace and permission mode when Character
                Arc asks for approval.
              </p>
              <a
                className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-foreground underline underline-offset-4"
                href="https://support.claude.com/en/articles/11175166-getting-started-with-custom-connectors-using-remote-mcp"
                target="_blank"
                rel="noreferrer"
              >
                Claude setup guide
                <ExternalLinkIcon className="size-3" aria-hidden="true" />
              </a>
            </details>

            <details className="p-3.5">
              <summary className="cursor-pointer text-sm font-medium">
                Codex &amp; Gemini CLI
              </summary>
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                Add the MCP Connection URL as a remote Streamable HTTP MCP
                server and run your CLI&apos;s OAuth login flow. The Gemini
                consumer web app does not currently load custom remote OAuth MCP
                connectors from URLs directly.
              </p>
              <div className="mt-2 flex flex-wrap gap-4 text-xs font-medium">
                <a
                  className="inline-flex items-center gap-1 underline underline-offset-4"
                  href="https://developers.openai.com/codex/mcp"
                  target="_blank"
                  rel="noreferrer"
                >
                  Codex MCP guide
                  <ExternalLinkIcon className="size-3" aria-hidden="true" />
                </a>
                <a
                  className="inline-flex items-center gap-1 underline underline-offset-4"
                  href="https://geminicli.com/docs/tools/mcp-server/"
                  target="_blank"
                  rel="noreferrer"
                >
                  Gemini CLI MCP guide
                  <ExternalLinkIcon className="size-3" aria-hidden="true" />
                </a>
              </div>
            </details>

            <details className="p-3.5">
              <summary className="cursor-pointer text-sm font-medium">
                Developer API keys (non-OAuth tools)
              </summary>
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                For local scripts or MCP clients without OAuth 2.1 support, you
                can generate a workspace-scoped API key in Developer settings.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-2.5 min-h-9"
                onClick={onDeveloper}
              >
                Open Developer settings
              </Button>
            </details>
          </div>
        </section>
      ) : null}
    </div>
  )
}
