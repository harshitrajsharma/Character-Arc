"use client"

import { DEFAULT_APP_TIMEZONE } from "@/lib/dates/timezone"
import { useMcpOAuthConnections } from "./mcp-oauth-connections"
import {
  CopyIcon,
  KeyRoundIcon,
  PlusIcon,
  RefreshCwIcon,
  Trash2Icon,
} from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { maskMcpTokenPrefix } from "@/lib/mcp/token-metadata"

export type McpTokenMetadata = {
  id: string
  name: string
  keyPrefix: string
  createdAt: string
  lastUsedAt: string | null
  purpose?: string | null
  profileKey?: string | null
  grantModel?: "LEGACY_COMPAT" | "CAPABILITY_GRANTS"
  isLegacy?: boolean
  capabilityGrants?: Array<{
    id: string
    major: number
    key: string
    title: string
    effect: "read" | "mutate"
  }>
  effectiveToolCount?: number
  expiresAt?: string | null
  isExpired?: boolean
  rotatedFromId?: string | null
}

const PROFILE_BADGES: Record<string, string> = {
  read_only: "Read-only",
  oauth_workspace: "Balanced (Read & Write)",
  non_destructive_authoring: "Authoring (No Deletes)",
  full_workbench: "Full Reviewed",
  legacy_full: "Legacy compatibility",
  custom: "Custom capabilities",
}

export function McpSettingsPanel({
  endpoint: fallbackEndpoint,
  workspaceId,
  viewerKey,
  canManageKeys,
  tokens,
  latestKey,
  pending,
  loading,
  unavailable,
  onReload,
  onCreate,
  onRotate,
  onRevoke,
  onCopy,
  onDismissKey,
}: {
  endpoint: string
  workspaceId: string
  viewerKey: string
  canManageKeys: boolean
  tokens: McpTokenMetadata[]
  latestKey: string | null
  pending: boolean
  loading: boolean
  unavailable: boolean
  onReload?: () => void
  onCreate: (trigger: HTMLButtonElement) => void
  onRotate?: (token: McpTokenMetadata, trigger: HTMLButtonElement) => void
  onRevoke: (token: McpTokenMetadata, trigger: HTMLButtonElement) => void
  onCopy: (value: string, label: string) => void
  onDismissKey: () => void
}) {
  const oauth = useMcpOAuthConnections(workspaceId, viewerKey)
  const endpoint = oauth.data?.endpoint ?? fallbackEndpoint
  const configuration = JSON.stringify(
    {
      mcpServers: {
        "character-arc": {
          url: endpoint,
          headers: { Authorization: "Bearer <YOUR_AGENT_KEY>" },
        },
      },
    },
    null,
    2
  )
  return (
    <div className="flex max-w-2xl min-w-0 flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-heading text-lg font-semibold">
            Developer connections
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Configure compatible clients with workspace API keys.
          </p>
        </div>
      </div>
      {latestKey ? (
        <Alert>
          <KeyRoundIcon />
          <AlertTitle>Save your new key now</AlertTitle>
          <AlertDescription className="flex min-w-0 flex-col gap-3">
            <p>
              This secret is shown once. Store it in your assistant’s credential
              settings; it cannot be retrieved after closing settings.
            </p>
            <Field>
              <FieldLabel htmlFor="new-agent-secret">New agent key</FieldLabel>
              <Input
                id="new-agent-secret"
                value={latestKey}
                readOnly
                className="min-h-11 font-mono"
              />
            </Field>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                className="min-h-11"
                onClick={() => onCopy(latestKey, "Agent key")}
              >
                <CopyIcon data-icon="inline-start" />
                Copy key
              </Button>
              <Button
                variant="ghost"
                className="min-h-11"
                onClick={onDismissKey}
              >
                I saved my key
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      ) : null}
      <section
        className="flex min-w-0 flex-col gap-4"
        aria-labelledby="mcp-connection-heading"
      >
        <div className="flex flex-wrap items-center gap-2">
          <h3 id="mcp-connection-heading" className="text-sm font-semibold">
            Connection
          </h3>
          <Badge variant="secondary">Streamable HTTP</Badge>
        </div>
        <Field>
          <FieldLabel htmlFor="agent-endpoint">Server URL</FieldLabel>
          <div className="flex min-w-0 gap-2">
            <Input
              id="agent-endpoint"
              readOnly
              value={endpoint}
              className="min-h-11 min-w-0 font-mono"
            />
            <Button
              variant="outline"
              className="min-h-11"
              onClick={() => onCopy(endpoint, "Server URL")}
            >
              <CopyIcon data-icon="inline-start" />
              Copy
            </Button>
          </div>
        </Field>
      </section>
      <details className="space-y-4 rounded-lg border border-border p-4" open>
        <summary className="cursor-pointer text-sm font-semibold">
          Developer API keys
        </summary>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            Use a Bearer header with an API key in developer clients.
          </p>
          <Button
            className="min-h-11"
            disabled={!canManageKeys || pending || loading || unavailable}
            onClick={(event) => onCreate(event.currentTarget)}
          >
            <PlusIcon data-icon="inline-start" />
            Create key
          </Button>
        </div>
        {!canManageKeys && !loading ? (
          <p className="text-sm text-muted-foreground">
            The workspace owner manages developer keys.
          </p>
        ) : null}
        <details className="min-w-0 rounded-lg border border-border p-4">
          <summary className="min-h-11 cursor-pointer text-sm font-medium">
            Example client configuration
          </summary>
          <pre className="mt-2 overflow-x-auto rounded-lg bg-muted p-3 font-mono text-xs leading-5 wrap-anywhere whitespace-pre-wrap">
            {configuration}
          </pre>
          <Button
            variant="outline"
            className="mt-3 min-h-11"
            onClick={() => onCopy(configuration, "Client configuration")}
          >
            <CopyIcon data-icon="inline-start" />
            Copy template
          </Button>
        </details>
        <section
          className="flex min-w-0 flex-col gap-3"
          aria-labelledby="mcp-keys-heading"
        >
          <h3 id="mcp-keys-heading" className="text-sm font-semibold">
            Active keys · {tokens.length}
          </h3>
          <p className="text-sm text-muted-foreground">
            Keys act with their creator’s current workspace access. Enabled
            tools, grants and each item’s agent-access setting still apply.
          </p>
          {unavailable ? (
            <Alert>
              <AlertTitle>Could not load agent keys</AlertTitle>
              <AlertDescription>
                Try again before creating or managing keys.
              </AlertDescription>
              {onReload ? (
                <Button
                  className="mt-3 min-h-11"
                  variant="outline"
                  disabled={loading}
                  onClick={onReload}
                >
                  Retry
                </Button>
              ) : null}
            </Alert>
          ) : loading && !tokens.length ? (
            <Skeleton className="h-24 w-full" />
          ) : tokens.length ? (
            <ul className="min-w-0 divide-y divide-border rounded-lg border border-border">
              {tokens.map((token) => {
                const profileLabel =
                  PROFILE_BADGES[token.profileKey ?? ""] ??
                  (token.isLegacy ? "Legacy compatibility" : "Scoped key")
                const grants = token.capabilityGrants ?? []
                return (
                  <li
                    key={token.id}
                    className="flex min-w-0 flex-col gap-3 p-4 sm:flex-row sm:items-start"
                  >
                    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-medium">
                          {token.name}
                        </p>
                        <Badge variant="secondary">{profileLabel}</Badge>
                        {token.isLegacy ? (
                          <Badge variant="outline">Legacy grant</Badge>
                        ) : null}
                        {token.isExpired ? (
                          <Badge variant="destructive">Expired</Badge>
                        ) : null}
                        {token.rotatedFromId ? (
                          <Badge variant="outline">Rotated</Badge>
                        ) : null}
                        {typeof token.effectiveToolCount === "number" ? (
                          <span className="text-xs text-muted-foreground">
                            {token.effectiveToolCount}{" "}
                            {token.effectiveToolCount === 1 ? "tool" : "tools"}
                          </span>
                        ) : null}
                      </div>
                      {token.purpose ? (
                        <p className="text-xs text-foreground/90 wrap-anywhere">
                          {token.purpose}
                        </p>
                      ) : null}
                      <p className="font-mono text-xs text-muted-foreground">
                        {maskMcpTokenPrefix(token.keyPrefix)}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Created{" "}
                        {new Date(token.createdAt).toLocaleDateString("en-GB", {
                          timeZone: DEFAULT_APP_TIMEZONE,
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        })}
                        {token.lastUsedAt
                          ? ` · Last used ${new Date(token.lastUsedAt).toLocaleDateString("en-GB", { timeZone: DEFAULT_APP_TIMEZONE, day: "numeric", month: "short" })}`
                          : " · Not used yet"}
                        {token.expiresAt
                          ? ` · ${token.isExpired ? "Expired" : "Expires"} ${new Date(token.expiresAt).toLocaleDateString("en-GB", { timeZone: DEFAULT_APP_TIMEZONE, day: "numeric", month: "short", year: "numeric" })}`
                          : " · No expiry"}
                      </p>
                      {grants.length > 0 ? (
                        <details className="pt-1 text-xs">
                          <summary className="cursor-pointer font-medium text-muted-foreground hover:text-foreground">
                            Effective authority ({grants.length}{" "}
                            {grants.length === 1
                              ? "capability"
                              : "capabilities"}
                            )
                          </summary>
                          <ul className="mt-2 space-y-1 rounded-lg border border-border/70 bg-muted/20 p-2.5">
                            {grants.map((cap) => (
                              <li
                                key={cap.key}
                                className="flex flex-wrap items-center justify-between gap-2"
                              >
                                <span className="text-foreground">
                                  {cap.title}{" "}
                                  <span className="font-mono text-[10px] text-muted-foreground">
                                    ({cap.key})
                                  </span>
                                </span>
                                <span className="text-[10px] text-muted-foreground uppercase">
                                  {cap.effect}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </details>
                      ) : null}
                    </div>
                    <div className="flex shrink-0 items-center gap-1 self-end sm:self-start">
                      {onRotate ? (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-11"
                          disabled={!canManageKeys || pending}
                          aria-label={`Rotate ${token.name}`}
                          title="Rotate secret"
                          onClick={(event) =>
                            onRotate(token, event.currentTarget)
                          }
                        >
                          <RefreshCwIcon />
                        </Button>
                      ) : null}
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-11"
                        disabled={!canManageKeys || pending}
                        aria-label={`Revoke ${token.name}`}
                        onClick={(event) => onRevoke(token, event.currentTarget)}
                      >
                        <Trash2Icon />
                      </Button>
                    </div>
                  </li>
                )
              })}
            </ul>
          ) : (
            <Empty variant="compact">
              <EmptyHeader>
                <EmptyTitle>No agent keys</EmptyTitle>
                <EmptyDescription>
                  Create a key when you’re ready to connect an assistant.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </section>
      </details>
    </div>
  )
}
