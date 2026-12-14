"use client"

import {
  McpOAuthConnections,
  useMcpOAuthConnections,
} from "./mcp-oauth-connections"
import { CopyIcon, KeyRoundIcon, PlusIcon, Trash2Icon } from "lucide-react"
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
}

export function McpSettingsPanel({
  endpoint: fallbackEndpoint,
  workspaceId,
  workspaceName,
  viewerKey,
  canManageKeys,
  tokens,
  latestKey,
  pending,
  loading,
  unavailable,
  onReload,
  onCreate,
  onRevoke,
  onCopy,
  onDismissKey,
}: {
  endpoint: string
  workspaceId: string
  workspaceName: string
  viewerKey: string
  canManageKeys: boolean
  tokens: McpTokenMetadata[]
  latestKey: string | null
  pending: boolean
  loading: boolean
  unavailable: boolean
  onReload?: () => void
  onCreate: (trigger: HTMLButtonElement) => void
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
          <h2 className="font-heading text-lg font-semibold">AI agents</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Connect an assistant to the enabled tools in this workspace.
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
        <p className="text-sm text-muted-foreground">
          {oauth.data?.enabled
            ? "Paste this URL into your assistant’s remote MCP settings. Sign in to Character Arc and approve the workspace and permissions you want to share."
            : "This deployment uses developer API keys for remote MCP. Add the key in your client’s authorization settings."}
        </p>
        {oauth.data?.enabled ? (
          <details className="rounded-lg border border-border p-4 text-sm">
            <summary className="cursor-pointer font-medium">
              Connect from your AI assistant
            </summary>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-muted-foreground">
              <li>
                ChatGPT and Claude have custom integration settings for remote
                MCP URLs.
              </li>
              <li>
                In Codex, add the server by URL and run{" "}
                <code>codex mcp login character-arc</code>.
              </li>
              <li>
                For a Gemini or other client that asks for registered OAuth
                credentials, use the client credentials issued for that
                integration.
              </li>
            </ul>
          </details>
        ) : null}
      </section>
      <McpOAuthConnections
        workspaceId={workspaceId}
        workspaceName={workspaceName}
        query={oauth}
      />
      <details
        className="space-y-4 rounded-lg border border-border p-4"
        open={!oauth.data?.enabled}
      >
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
              {tokens.map((token) => (
                <li
                  key={token.id}
                  className="flex min-w-0 items-start gap-3 p-4"
                >
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <p className="truncate text-sm font-medium">{token.name}</p>
                    <p className="font-mono text-xs text-muted-foreground">
                      {maskMcpTokenPrefix(token.keyPrefix)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Created{" "}
                      {new Date(token.createdAt).toLocaleDateString("en-GB", {
                        timeZone: "Asia/Kolkata",
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                      {token.lastUsedAt
                        ? ` · Last used ${new Date(token.lastUsedAt).toLocaleDateString("en-GB", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" })}`
                        : " · Not used yet"}
                    </p>
                  </div>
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
                </li>
              ))}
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
