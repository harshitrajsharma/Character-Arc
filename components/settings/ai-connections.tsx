"use client"

import { CheckIcon, CopyIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  McpOAuthConnections,
  useMcpOAuthConnections,
} from "./mcp-oauth-connections"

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
  const url = query.data?.endpoint ?? endpoint

  return (
    <div className="max-w-2xl min-w-0 space-y-6">
      <p className="text-sm text-muted-foreground">
        Let an AI assistant read your study plans and, with your permission,
        record learning progress in this workspace.
      </p>
      <section className="space-y-2" aria-labelledby="connection-url-heading">
        <h2
          id="connection-url-heading"
          className="font-heading text-sm font-semibold"
        >
          Connection URL
        </h2>
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-muted/20 p-3">
          <code className="min-w-0 flex-1 basis-48 font-mono text-xs wrap-anywhere select-all">
            {url}
          </code>
          <Button
            type="button"
            variant="outline"
            onClick={() => onCopy(url, "Connection URL")}
          >
            {copied ? (
              <CheckIcon aria-hidden="true" />
            ) : (
              <CopyIcon aria-hidden="true" />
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
        <section className="space-y-2 rounded-2xl border border-border p-4 text-sm">
          <h2 className="font-medium">
            Assistant sign-in is unavailable on this deployment
          </h2>
          <p className="text-muted-foreground">
            A compatible developer client can connect using a workspace API key.
          </p>
          <Button type="button" variant="outline" onClick={onDeveloper}>
            Open Developer settings
          </Button>
        </section>
      ) : null}
      {query.data?.enabled && (
        <section
          aria-labelledby="connection-guides-heading"
          className="space-y-2"
        >
          <h2
            id="connection-guides-heading"
            className="font-heading text-sm font-semibold"
          >
            Connection guides
          </h2>
          <p className="text-sm text-muted-foreground">
            These clients document custom MCP connections. Availability depends
            on the client and account. Character Arc interoperability requires
            an end-to-end check in each client.
          </p>
          <div className="divide-y divide-border rounded-2xl border border-border bg-muted/20">
            <details className="p-3">
              <summary className="cursor-pointer font-medium">ChatGPT</summary>
              <p className="mt-2 text-sm text-muted-foreground">
                If your account allows custom apps, open the custom app setup,
                enter the Connection URL, and follow the sign-in and workspace
                approval prompts.
              </p>
              <a
                className="mt-2 inline-block text-sm underline"
                href="https://developers.openai.com/apps-sdk/deploy/connect-chatgpt"
                target="_blank"
                rel="noreferrer"
              >
                ChatGPT setup guide
              </a>
            </details>
            <details className="p-3">
              <summary className="cursor-pointer font-medium">Claude</summary>
              <p className="mt-2 text-sm text-muted-foreground">
                In Claude’s connector settings, add a custom connector by URL.
                Review the workspace access when Character Arc asks for
                approval.
              </p>
              <a
                className="mt-2 inline-block text-sm underline"
                href="https://support.claude.com/en/articles/11175166-getting-started-with-custom-connectors-using-remote-mcp"
                target="_blank"
                rel="noreferrer"
              >
                Claude setup guide
              </a>
            </details>
            <details className="p-3">
              <summary className="cursor-pointer font-medium">
                Codex and Gemini CLI
              </summary>
              <p className="mt-2 text-sm text-muted-foreground">
                Add the URL as a remote MCP server and use your client’s OAuth
                sign-in command. The Gemini consumer app has a separate
                connection experience.
              </p>
              <div className="mt-2 flex flex-wrap gap-3 text-sm underline">
                <a
                  href="https://developers.openai.com/codex/mcp"
                  target="_blank"
                  rel="noreferrer"
                >
                  Codex MCP guide
                </a>
                <a
                  href="https://geminicli.com/docs/tools/mcp-server/"
                  target="_blank"
                  rel="noreferrer"
                >
                  Gemini CLI MCP guide
                </a>
              </div>
            </details>
          </div>
        </section>
      )}
      <McpOAuthConnections
        workspaceId={workspaceId}
        workspaceName={workspaceName}
        query={query}
      />
    </div>
  )
}
