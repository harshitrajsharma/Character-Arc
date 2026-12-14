"use client"

import { useMutation, useQuery } from "@tanstack/react-query"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  getMcpOAuthConnections,
  revokeMcpOAuthConnection,
} from "@/lib/mcp/oauth/connection-actions"

export function useMcpOAuthConnections(
  workspaceId: string,
  viewerKey: string,
  active = true
) {
  return useQuery({
    queryKey: ["mcp-oauth-connections", viewerKey, workspaceId],
    enabled: active && Boolean(workspaceId && viewerKey),
    queryFn: () => getMcpOAuthConnections(workspaceId),
  })
}

export function McpOAuthConnections({
  workspaceId,
  workspaceName,
  query,
}: {
  workspaceId: string
  workspaceName: string
  query: ReturnType<typeof useMcpOAuthConnections>
}) {
  const revoke = useMutation({
    mutationFn: (connectionId: string) =>
      revokeMcpOAuthConnection(workspaceId, connectionId),
    onSuccess: ({ providerDisconnected }) => {
      if (providerDisconnected) toast.success("AI connection revoked")
      else
        toast.warning(
          "Workspace access is revoked. Retry disconnecting the application from Supabase."
        )
      void query.refetch()
    },
    onError: () => toast.error("Could not update the connection. Try again."),
  })
  if (query.isError)
    return (
      <Button
        type="button"
        variant="outline"
        onClick={() => void query.refetch()}
      >
        Retry loading AI connections
      </Button>
    )
  if (!query.data?.enabled) return null
  const date = (value: string) =>
    new Date(value).toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    })
  return (
    <section className="space-y-3" aria-labelledby="connected-ai-apps">
      <h3 id="connected-ai-apps" className="text-sm font-semibold">
        Authorized applications
      </h3>
      {query.data.connections.length ? (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {query.data.connections.map((connection) => (
            <li
              className="flex flex-wrap items-start justify-between gap-3 p-4"
              key={connection.id}
            >
              <div className="min-w-0 space-y-1 text-sm break-words">
                <p className="font-medium">{connection.clientName}</p>
                <p className="text-muted-foreground">
                  {connection.redirectOrigin}
                </p>
                <p className="text-muted-foreground">
                  {workspaceName} ·{" "}
                  {connection.canWrite
                    ? "Read and learning updates"
                    : "Read only"}
                </p>
                <p className="text-muted-foreground">
                  Authorized {date(connection.approvedAt)}
                  {connection.lastUsedAt
                    ? ` · Last used ${date(connection.lastUsedAt)}`
                    : ""}
                </p>
                {connection.revokedAt ? (
                  <p className="text-muted-foreground">
                    Workspace access revoked. Provider disconnect is pending.
                  </p>
                ) : null}
              </div>
              <Button
                type="button"
                variant="outline"
                disabled={revoke.isPending}
                onClick={() => revoke.mutate(connection.id)}
                aria-label={`Revoke ${connection.clientName}`}
              >
                {connection.revokedAt ? "Retry disconnect" : "Revoke access"}
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">
          No AI applications have been authorized for this workspace.
        </p>
      )}
    </section>
  )
}
