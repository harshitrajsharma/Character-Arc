"use client"

import { useMutation, useQuery } from "@tanstack/react-query"
import {
  AlertCircleIcon,
  CheckCircle2Icon,
  Clock3Icon,
  RefreshCwIcon,
} from "lucide-react"
import { toast } from "sonner"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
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
      else {
        toast.warning(
          "Workspace access is revoked. Retry disconnecting the application from Supabase."
        )
      }
      void query.refetch()
    },
    onError: () => toast.error("Could not update the connection. Try again."),
  })

  if (query.isError) {
    return (
      <section className="space-y-3" aria-labelledby="connected-ai-apps">
        <h3 id="connected-ai-apps" className="font-heading text-sm font-semibold">
          Connected applications
        </h3>
        <Alert variant="destructive">
          <AlertCircleIcon aria-hidden="true" />
          <AlertTitle>Could not load connected applications</AlertTitle>
          <AlertDescription className="space-y-2.5">
            <p>
              Character Arc could not check authorized applications for this
              workspace right now.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-10 sm:min-h-8"
              onClick={() => void query.refetch()}
            >
              <RefreshCwIcon data-icon="inline-start" aria-hidden="true" />
              Retry loading AI connections
            </Button>
          </AlertDescription>
        </Alert>
      </section>
    )
  }

  if (!query.data?.enabled) return null

  const formatDate = (value: string) =>
    new Date(value).toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    })

  return (
    <section className="space-y-3" aria-labelledby="connected-ai-apps">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="connected-ai-apps" className="font-heading text-sm font-semibold">
          Connected applications
        </h3>
        {query.data.connections.length > 0 ? (
          <span className="text-xs text-muted-foreground">
            {query.data.connections.length} authorized
          </span>
        ) : null}
      </div>

      {query.data.connections.length ? (
        <ul className="divide-y divide-border rounded-2xl border border-border bg-card/60">
          {query.data.connections.map((connection) => {
            const isPendingDisconnect = Boolean(connection.revokedAt)
            return (
              <li
                key={connection.id}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between"
              >
                <div className="min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-foreground wrap-anywhere">
                      {connection.clientName}
                    </span>
                    {isPendingDisconnect ? (
                      <Badge
                        variant="outline"
                        className="border-brand-amber-line bg-brand-amber-soft text-brand-amber-ink"
                      >
                        <Clock3Icon aria-hidden="true" />
                        Disconnect pending
                      </Badge>
                    ) : (
                      <Badge
                        variant="outline"
                        className="border-brand-cyan-line bg-brand-cyan-soft text-brand-cyan-ink"
                      >
                        <CheckCircle2Icon aria-hidden="true" />
                        Connected
                      </Badge>
                    )}
                    <Badge variant="secondary">
                      {connection.canWrite
                        ? "Read & Write"
                        : "Read-only"}
                    </Badge>
                  </div>

                  <p className="font-mono text-xs text-muted-foreground wrap-anywhere">
                    {connection.redirectOrigin}
                  </p>

                  <p className="text-xs text-muted-foreground">
                    {workspaceName} · Authorized{" "}
                    {formatDate(connection.approvedAt)} ·{" "}
                    {connection.lastUsedAt
                      ? `Last used ${formatDate(connection.lastUsedAt)}`
                      : "Not used yet"}
                  </p>

                  {isPendingDisconnect ? (
                    <p className="text-xs text-brand-amber-ink">
                      Workspace access revoked. Retry disconnecting the
                      application from Supabase.
                    </p>
                  ) : null}
                </div>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-10 w-full shrink-0 sm:min-h-9 sm:w-auto"
                  disabled={revoke.isPending}
                  onClick={() => revoke.mutate(connection.id)}
                  aria-label={`Revoke ${connection.clientName}`}
                >
                  {revoke.isPending ? (
                    <>
                      <Spinner data-icon="inline-start" />
                      Updating…
                    </>
                  ) : isPendingDisconnect ? (
                    "Retry disconnect"
                  ) : (
                    "Revoke access"
                  )}
                </Button>
              </li>
            )
          })}
        </ul>
      ) : (
        <div className="rounded-2xl border border-border/70 bg-surface-inset p-4 text-sm inset-shadow-recessed">
          <p className="font-medium text-foreground">
            No connected applications yet
          </p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Opening an assistant starts onboarding in a new tab. Workspace
            access only appears here after you authorize the app on Character
            Arc.
          </p>
        </div>
      )}
    </section>
  )
}
