"use client"

import { useState } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"
import {
  AlertCircleIcon,
  CheckCircle2Icon,
  ChevronDownIcon,
  Clock3Icon,
  RefreshCwIcon,
} from "lucide-react"
import { toast } from "sonner"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { Spinner } from "@/components/ui/spinner"
import {
  getMcpOAuthConnections,
  reduceMcpOAuthConnectionAccess,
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

export type McpOAuthConnectionListItem = {
  id: string
  clientId?: string
  clientName: string
  redirectOrigin: string
  canWrite: boolean
  approvedAt: string
  revokedAt: string | null
  lastUsedAt: string | null
  grantModel?: "LEGACY_COMPAT" | "CAPABILITY_GRANTS"
  isLegacy?: boolean
  capabilityLabels?: Array<{
    id: string
    major: number
    key: string
    title: string
    effect: "read" | "mutate"
  }>
  effectiveToolCount?: number
  purpose?: string | null
  expiresAt?: string | null
  isExpired?: boolean
}

function ConnectionCapabilityEditor({
  workspaceId,
  connection,
  disabled,
  onSaved,
}: {
  workspaceId: string
  connection: McpOAuthConnectionListItem
  disabled: boolean
  onSaved: () => void
}) {
  const capabilities = connection.capabilityLabels ?? []
  const [selectedKeys, setSelectedKeys] = useState<string[]>(() =>
    capabilities.map((cap) => cap.key)
  )
  const reduceMutation = useMutation({
    mutationFn: (capabilityKeys: string[]) =>
      reduceMcpOAuthConnectionAccess({
        workspaceId,
        connectionId: connection.id,
        capabilityKeys,
      }),
    onSuccess: (result) => {
      if (result.updated) {
        toast.success(
          `Access reduced (${result.effectiveToolCount} active ${result.effectiveToolCount === 1 ? "tool" : "tools"})`
        )
      } else {
        toast.info("Permissions already match this selection.")
      }
      onSaved()
    },
    onError: (error) => {
      toast.error(
        error instanceof Error
          ? error.message
          : "Could not update connection capabilities."
      )
    },
  })

  if (!capabilities.length) return null

  const currentKeySet = new Set(capabilities.map((cap) => cap.key))
  const selectedKeySet = new Set(selectedKeys)
  const hasReduction =
    selectedKeys.length > 0 &&
    selectedKeys.length < capabilities.length &&
    selectedKeys.every((key) => currentKeySet.has(key))
  const readOnlyKeys = capabilities
    .filter((cap) => cap.effect === "read")
    .map((cap) => cap.key)

  function toggleKey(key: string) {
    setSelectedKeys((current) =>
      current.includes(key)
        ? current.filter((item) => item !== key)
        : [...current, key]
    )
  }

  return (
    <Collapsible className="pt-1">
      <CollapsibleTrigger className="inline-flex min-h-9 items-center gap-1.5 text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
        <span>Capabilities &amp; narrowing ({capabilities.length})</span>
        <ChevronDownIcon className="size-3.5" aria-hidden="true" />
      </CollapsibleTrigger>
      <CollapsibleContent className="mt-2.5 space-y-3 rounded-xl border border-border/70 bg-muted/20 p-3 text-xs">
        <p className="text-muted-foreground">
          Uncheck capabilities below to narrow what this app can access. To
          expand permissions, reconnect from your AI assistant.
        </p>
        <div className="space-y-1.5">
          {capabilities.map((cap) => (
            <label
              key={cap.key}
              className="flex cursor-pointer items-start gap-2 rounded-lg border border-border/60 bg-background/70 px-2.5 py-2"
            >
              <input
                type="checkbox"
                checked={selectedKeySet.has(cap.key)}
                disabled={disabled || reduceMutation.isPending}
                onChange={() => toggleKey(cap.key)}
                className="mt-0.5 size-4 rounded border-input accent-primary"
              />
              <span className="min-w-0 flex-1">
                <span className="font-medium text-foreground">{cap.title}</span>{" "}
                <span className="font-mono text-[10px] text-muted-foreground">
                  ({cap.key})
                </span>
              </span>
              <Badge variant="outline" className="shrink-0 text-[10px]">
                {cap.effect === "mutate" ? "Write" : "Read"}
              </Badge>
            </label>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          {connection.canWrite && readOnlyKeys.length > 0 ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-9 text-xs"
              disabled={disabled || reduceMutation.isPending}
              onClick={() => {
                setSelectedKeys(readOnlyKeys)
                reduceMutation.mutate(readOnlyKeys)
              }}
            >
              Switch to Read-only
            </Button>
          ) : (
            <span />
          )}
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="min-h-9 text-xs"
            disabled={
              disabled || reduceMutation.isPending || !hasReduction
            }
            onClick={() => reduceMutation.mutate(selectedKeys)}
          >
            {reduceMutation.isPending ? "Saving…" : "Apply narrowed access"}
          </Button>
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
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
          {query.data.connections.map((rawConnection) => {
            const connection = rawConnection as McpOAuthConnectionListItem
            const isPendingDisconnect = Boolean(connection.revokedAt)
            const isLegacy =
              connection.isLegacy ?? connection.grantModel === "LEGACY_COMPAT"
            const isExpired = Boolean(connection.isExpired)
            const isRevokingThis =
              revoke.isPending && revoke.variables === connection.id
            return (
              <li
                key={connection.id}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between"
              >
                <div className="min-w-0 flex-1 space-y-2">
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
                    ) : isExpired ? (
                      <Badge variant="destructive">Expired</Badge>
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
                      {connection.canWrite ? "Read & Write" : "Read-only"}
                    </Badge>
                    {isLegacy ? (
                      <Badge variant="outline">Legacy grant</Badge>
                    ) : null}
                    {typeof connection.effectiveToolCount === "number" ? (
                      <span className="text-xs text-muted-foreground">
                        {connection.effectiveToolCount}{" "}
                        {connection.effectiveToolCount === 1 ? "tool" : "tools"}
                      </span>
                    ) : null}
                  </div>

                  {connection.purpose ? (
                    <p className="text-xs text-foreground/90 wrap-anywhere">
                      {connection.purpose}
                    </p>
                  ) : null}

                  <p className="font-mono text-xs text-muted-foreground wrap-anywhere">
                    {connection.redirectOrigin}
                  </p>

                  <p className="text-xs text-muted-foreground">
                    {workspaceName} · Authorized{" "}
                    {formatDate(connection.approvedAt)} ·{" "}
                    {connection.lastUsedAt
                      ? `Last used ${formatDate(connection.lastUsedAt)}`
                      : "Not used yet"}
                    {connection.expiresAt
                      ? ` · ${isExpired ? "Expired" : "Expires"} ${formatDate(connection.expiresAt)}`
                      : ""}
                  </p>

                  {isPendingDisconnect ? (
                    <p className="text-xs text-brand-amber-ink">
                      Workspace access revoked. Retry disconnecting the
                      application from Supabase.
                    </p>
                  ) : !isExpired ? (
                    <ConnectionCapabilityEditor
                      key={`${connection.id}:${(connection.capabilityLabels ?? []).map((item) => item.key).join(",")}`}
                      workspaceId={workspaceId}
                      connection={connection}
                      disabled={isRevokingThis}
                      onSaved={() => void query.refetch()}
                    />
                  ) : null}
                </div>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-10 w-full shrink-0 sm:min-h-9 sm:w-auto"
                  disabled={isRevokingThis}
                  onClick={() => revoke.mutate(connection.id)}
                  aria-label={`Revoke ${connection.clientName}`}
                >
                  {isRevokingThis ? (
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
