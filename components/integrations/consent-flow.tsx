"use client"

import { useActionState, useState } from "react"
import Link from "next/link"
import {
  BotIcon,
  CheckIcon,
  ChevronDownIcon,
  CircleAlertIcon,
  EyeIcon,
  GlobeLockIcon,
  KeyRoundIcon,
  LogInIcon,
  PencilLineIcon,
  ShieldCheckIcon,
  UserCheckIcon,
} from "lucide-react"

import { SubmitButton } from "@/components/auth/submit-button"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Spinner } from "@/components/ui/spinner"
import {
  decideMcpOAuthConsent,
  switchConsentAccount,
} from "@/lib/mcp/oauth/connection-actions"
import {
  consentReturnPath,
  type ConsentMembershipOption,
  type McpConsentActionState,
  type McpOAuthConsentDetails,
} from "@/lib/mcp/oauth/consent-state"
import { cn } from "@/lib/utils"

const SCOPE_DESCRIPTIONS = new Map<string, string>([
  ["openid", "Confirm your Character Arc account identity"],
  ["profile", "Read your profile display name and avatar"],
  ["email", "Read your account email address"],
  ["phone", "Read your account phone number"],
  ["offline_access", "Keep access active between sessions until you revoke it"],
])

function roleDisplay(role: ConsentMembershipOption["role"]) {
  if (role === "OWNER") return "Owner"
  if (role === "EDITOR") return "Editor"
  return "Viewer (read-only)"
}

const initialActionState: McpConsentActionState = { status: "idle" }

export function ConsentFlow({
  consent,
}: {
  consent: McpOAuthConsentDetails
}) {
  const existing = consent.existingConnection
  const matchingExistingWorkspace =
    existing?.state === "active" &&
    existing.redirectOrigin === consent.origin &&
    consent.memberships.some(
      (item) => item.workspace.id === existing.workspaceId
    )
      ? existing
      : null

  const defaultWorkspaceId =
    matchingExistingWorkspace?.workspaceId ??
    consent.memberships[0]?.workspace.id ??
    ""

  const [selectedWorkspaceId, setSelectedWorkspaceId] =
    useState<string>(defaultWorkspaceId)

  const selectedMembership =
    consent.memberships.find(
      (item) => item.workspace.id === selectedWorkspaceId
    ) ?? consent.memberships[0]

  const workspaceAllowsWrite = Boolean(
    selectedMembership && selectedMembership.role !== "VIEWER"
  )

  const defaultMode: "read" | "write" = matchingExistingWorkspace
    ? matchingExistingWorkspace.canWrite && workspaceAllowsWrite
      ? "write"
      : "read"
    : workspaceAllowsWrite
      ? "write"
      : "read"

  const [mode, setMode] = useState<"read" | "write">(defaultMode)
  const [preferredReadOnly, setPreferredReadOnly] = useState<boolean>(
    defaultMode === "read" && workspaceAllowsWrite
  )
  const [scopesOpen, setScopesOpen] = useState(false)
  const [pendingDecision, setPendingDecision] = useState<
    "approve" | "deny" | null
  >(null)

  const boundDecide = decideMcpOAuthConsent.bind(null, consent.authorizationId)
  const [actionState, formAction, isPending] = useActionState(
    boundDecide,
    initialActionState
  )

  const hasMemberships = consent.memberships.length > 0
  const hasPendingDisconnect =
    existing?.state === "pending_provider_disconnect"
  const hasUnrecoverableConflict =
    existing?.state === "active" && !matchingExistingWorkspace
  const hasSelectedActiveMismatch = Boolean(
    matchingExistingWorkspace &&
      (matchingExistingWorkspace.workspaceId !== selectedWorkspaceId ||
        matchingExistingWorkspace.canWrite !== (mode === "write"))
  )

  const canSubmitApprove =
    hasMemberships &&
    !hasPendingDisconnect &&
    !hasUnrecoverableConflict &&
    !hasSelectedActiveMismatch

  const workspaceSelectItems = consent.memberships.map((membership) => ({
    value: membership.workspace.id,
    label: `${membership.workspace.name} · ${roleDisplay(membership.role)}`,
  }))

  const activePending = isPending ? pendingDecision : null
  const loginHref = `/login?next=${encodeURIComponent(consentReturnPath(consent.authorizationId))}`

  function handleWorkspaceChange(nextWorkspaceId: string | null) {
    if (!nextWorkspaceId) return
    setSelectedWorkspaceId(nextWorkspaceId)
    const nextMembership = consent.memberships.find(
      (item) => item.workspace.id === nextWorkspaceId
    )
    const nextAllowsWrite = Boolean(
      nextMembership && nextMembership.role !== "VIEWER"
    )
    const existingForWorkspace =
      existing?.state === "active" &&
      existing.redirectOrigin === consent.origin &&
      existing.workspaceId === nextWorkspaceId
        ? existing
        : null
    if (existingForWorkspace) {
      setMode(
        existingForWorkspace.canWrite && nextAllowsWrite ? "write" : "read"
      )
      return
    }
    if (!nextAllowsWrite) {
      setMode("read")
      return
    }
    setMode(preferredReadOnly ? "read" : "write")
  }

  return (
    <section
      aria-labelledby="consent-heading"
      className="rounded-3xl border border-border bg-card/90 p-5 shadow-sm ring-1 ring-foreground/5 backdrop-blur-xl sm:p-7 dark:ring-foreground/10"
    >
      <div className="space-y-6">
        {/* Application & heading */}
        <header className="flex flex-col gap-3.5 sm:flex-row sm:items-start">
          <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl border border-brand-cyan-line bg-brand-cyan-soft text-brand-cyan-ink">
            <BotIcon className="size-6" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1 space-y-1.5">
            <h1
              id="consent-heading"
              className="font-heading text-xl leading-snug font-semibold tracking-tight text-foreground wrap-anywhere sm:text-2xl"
            >
              Connect {consent.clientName} to Character Arc
            </h1>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Review the verified destination, choose a workspace, and decide
              how much access to grant.
            </p>
            {consent.hasClientSuppliedName ? (
              <p className="text-xs text-muted-foreground">
                Application name is self-reported by the client
                {consent.clientOrigin ? (
                  <>
                    {" "}
                    (<span className="font-mono">{consent.clientOrigin}</span>)
                  </>
                ) : null}
                . Verify the callback origin below before allowing access.
              </p>
            ) : null}
          </div>
        </header>

        {/* Signed-in account + verified callback origin */}
        <div className="rounded-2xl border border-border/70 bg-surface-inset p-4 inset-shadow-recessed">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-start gap-2.5">
              <UserCheckIcon
                className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="text-xs font-medium text-muted-foreground">
                  Signed in as
                </p>
                <p className="text-sm font-medium text-foreground wrap-anywhere">
                  {consent.accountName ? (
                    <>
                      {consent.accountName}{" "}
                      {consent.accountEmail ? (
                        <span className="font-normal text-muted-foreground">
                          ({consent.accountEmail})
                        </span>
                      ) : null}
                    </>
                  ) : (
                    (consent.accountEmail ?? "Verified Character Arc account")
                  )}
                </p>
              </div>
            </div>

            <form
              action={switchConsentAccount.bind(null, consent.authorizationId)}
            >
              <SubmitButton
                variant="ghost"
                size="sm"
                className="min-h-11 px-3 text-muted-foreground hover:text-foreground sm:min-h-8"
                pendingLabel="Switching..."
              >
                Switch account
              </SubmitButton>
            </form>
          </div>

          <Separator className="my-3.5" />

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <GlobeLockIcon className="size-3.5" aria-hidden="true" />
                Verified callback origin
              </span>
              <Badge
                variant="outline"
                className="border-brand-cyan-line bg-brand-cyan-soft text-brand-cyan-ink"
              >
                <ShieldCheckIcon aria-hidden="true" />
                Provider verified
              </Badge>
            </div>
            <p className="font-mono text-xs font-medium text-foreground wrap-anywhere sm:text-sm">
              {consent.origin}
            </p>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {consent.isLoopbackCallback
                ? "Verified local callback on this device. Confirm you initiated this connection from your assistant."
                : "Verified by Supabase Auth. After you decide, your browser redirects back to this origin."}
            </p>
          </div>
        </div>

        {/* Pre-submit status & conflict alerts */}
        {!hasMemberships ? (
          <Alert variant="destructive">
            <CircleAlertIcon aria-hidden="true" />
            <AlertTitle>No accessible workspaces</AlertTitle>
            <AlertDescription className="space-y-3">
              <p>
                This account has no active workspace right now. Restore or
                create a workspace in Character Arc before granting access, or
                deny this request to return to your assistant.
              </p>
              <Link
                href="/workspace"
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                  "min-h-11 sm:min-h-8"
                )}
              >
                Open Workspace
              </Link>
            </AlertDescription>
          </Alert>
        ) : null}

        {hasPendingDisconnect ? (
          <Alert variant="destructive">
            <CircleAlertIcon aria-hidden="true" />
            <AlertTitle>Disconnect pending completion</AlertTitle>
            <AlertDescription className="space-y-3">
              <p>
                You revoked workspace access for this application in Character
                Arc, but provider disconnect did not finish yet. Retry
                disconnecting it in Settings → AI Connections before
                connecting again, or deny this request.
              </p>
              <Link
                href="/workspace"
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                  "min-h-11 sm:min-h-8"
                )}
              >
                Open Character Arc Settings
              </Link>
            </AlertDescription>
          </Alert>
        ) : null}

        {hasUnrecoverableConflict ? (
          <Alert variant="destructive">
            <CircleAlertIcon aria-hidden="true" />
            <AlertTitle>Existing connection conflict</AlertTitle>
            <AlertDescription className="space-y-3">
              <p>
                This client is already connected to another workspace or
                callback origin ({existing?.redirectOrigin}). Revoke the
                existing connection in Settings → AI Connections before
                approving new access.
              </p>
              <Link
                href="/workspace"
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                  "min-h-11 sm:min-h-8"
                )}
              >
                Manage AI Connections
              </Link>
            </AlertDescription>
          </Alert>
        ) : null}

        {matchingExistingWorkspace ? (
          <Alert
            variant={hasSelectedActiveMismatch ? "destructive" : "default"}
          >
            <CircleAlertIcon aria-hidden="true" />
            <AlertTitle>
              {hasSelectedActiveMismatch
                ? "Revoke existing connection to change access"
                : "Already connected to this workspace"}
            </AlertTitle>
            <AlertDescription>
              {matchingExistingWorkspace.workspaceName ?? "This workspace"} is
              currently authorized with{" "}
              <strong>
                {matchingExistingWorkspace.canWrite
                  ? "Read & Write access"
                  : "Read-only access"}
              </strong>
              .{" "}
              {hasSelectedActiveMismatch
                ? "Open Settings → AI Connections to revoke the active connection before switching workspaces or permissions."
                : "Approving with these same settings preserves your active connection."}
            </AlertDescription>
          </Alert>
        ) : null}

        {/* Consent decision form */}
        <form
          action={formAction}
          onSubmit={(event) => {
            const submitter = (event.nativeEvent as SubmitEvent)
              .submitter as HTMLButtonElement | null
            if (
              submitter?.value === "approve" ||
              submitter?.value === "deny"
            ) {
              setPendingDecision(submitter.value)
            } else {
              setPendingDecision(null)
            }
          }}
          className="space-y-5"
        >
          {actionState.status === "error" ? (
            <Alert variant="destructive" role="alert">
              <CircleAlertIcon aria-hidden="true" />
              <AlertTitle>{actionState.error.title}</AlertTitle>
              <AlertDescription className="space-y-2.5">
                <p>{actionState.error.message}</p>
                <p className="text-xs opacity-90">
                  {actionState.error.recovery}
                </p>
                {actionState.error.code === "auth_required" ? (
                  <Link
                    href={loginHref}
                    className={cn(
                      buttonVariants({ variant: "outline", size: "sm" }),
                      "min-h-11 sm:min-h-8"
                    )}
                  >
                    <LogInIcon data-icon="inline-start" aria-hidden="true" />
                    Sign in to continue
                  </Link>
                ) : null}
              </AlertDescription>
            </Alert>
          ) : null}

          {hasMemberships ? (
            <FieldGroup className="gap-5">
              {/* Workspace Selector */}
              <Field>
                <FieldLabel
                  htmlFor="consent-workspace"
                  className="text-foreground"
                >
                  Workspace
                </FieldLabel>
                <input
                  type="hidden"
                  name="workspace"
                  value={selectedWorkspaceId}
                />
                <Select
                  items={workspaceSelectItems}
                  value={selectedWorkspaceId}
                  onValueChange={handleWorkspaceChange}
                >
                  <SelectTrigger
                    id="consent-workspace"
                    className="h-11! w-full min-w-0 rounded-xl border-input bg-background/70 px-3.5 text-sm hover:bg-muted/40"
                  >
                    <SelectValue className="min-w-0 truncate" />
                  </SelectTrigger>
                  <SelectContent alignItemWithTrigger={false}>
                    <SelectGroup>
                      {consent.memberships.map(({ workspace, role }) => (
                        <SelectItem
                          key={workspace.id}
                          value={workspace.id}
                          className="min-h-11"
                        >
                          <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
                            <span className="truncate">{workspace.name}</span>
                            <span className="shrink-0 text-xs text-muted-foreground">
                              {roleDisplay(role)}
                            </span>
                          </span>
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
                <FieldDescription className="text-xs">
                  Access is strictly confined to this workspace and items you
                  make visible to AI agents.
                </FieldDescription>
              </Field>

              {/* Permission Mode Selector */}
              <fieldset className="space-y-2.5">
                <legend className="text-sm font-medium text-foreground">
                  Workspace permissions
                </legend>

                <div
                  role="radiogroup"
                  aria-label="Workspace permissions"
                  className="grid gap-3"
                >
                  {/* 1. Read & Write access (Default for eligible memberships) */}
                  <label
                    className={cn(
                      "group relative flex items-start gap-3.5 rounded-2xl border p-4 transition-colors outline-none focus-within:ring-3 focus-within:ring-ring/30",
                      !workspaceAllowsWrite
                        ? "cursor-not-allowed border-border/70 bg-muted/30 opacity-65"
                        : mode === "write"
                          ? "border-brand-cyan-line bg-brand-cyan-soft/70 cursor-pointer"
                          : "cursor-pointer border-border bg-background/50 hover:bg-muted/40"
                    )}
                  >
                    <input
                      type="radio"
                      name="mode"
                      value="write"
                      checked={mode === "write"}
                      disabled={!workspaceAllowsWrite}
                      onChange={() => {
                        if (workspaceAllowsWrite) {
                          setMode("write")
                          setPreferredReadOnly(false)
                        }
                      }}
                      className="sr-only"
                    />
                    <span
                      aria-hidden="true"
                      className={cn(
                        "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl border",
                        mode === "write" && workspaceAllowsWrite
                          ? "border-brand-cyan-line bg-brand-cyan text-brand-cyan-foreground"
                          : "border-border bg-muted text-muted-foreground"
                      )}
                    >
                      <PencilLineIcon className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1 space-y-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-foreground">
                          Read &amp; Write access
                        </span>
                        {workspaceAllowsWrite ? (
                          <Badge
                            variant={mode === "write" ? "outline" : "secondary"}
                            className={cn(
                              mode === "write" &&
                                "border-brand-cyan-line bg-background/70 text-brand-cyan-ink"
                            )}
                          >
                            Default
                          </Badge>
                        ) : (
                          <Badge variant="outline">Viewer role</Badge>
                        )}
                      </span>
                      <span className="block text-xs leading-relaxed text-muted-foreground">
                        {workspaceAllowsWrite
                          ? "Read visible exams, subjects, syllabus topics, progress summaries, and assessment listings, plus create study plans and subjects, record topic progress, draft practice assessments, and take or submit attempts. Resource visibility rules and destructive delete blocks stay enforced."
                          : `Unavailable because your role in ${selectedMembership?.workspace.name ?? "this workspace"} is Viewer (read-only).`}
                      </span>
                    </span>
                    <span
                      aria-hidden="true"
                      className={cn(
                        "mt-1 flex size-5 shrink-0 items-center justify-center rounded-full border",
                        mode === "write" && workspaceAllowsWrite
                          ? "border-brand-cyan bg-brand-cyan text-brand-cyan-foreground"
                          : "border-input bg-background"
                      )}
                    >
                      {mode === "write" && workspaceAllowsWrite ? (
                        <CheckIcon className="size-3" strokeWidth={3} />
                      ) : null}
                    </span>
                  </label>

                  {/* 2. Read-only access (Restricted alternative) */}
                  <label
                    className={cn(
                      "group relative flex cursor-pointer items-start gap-3.5 rounded-2xl border p-4 transition-colors outline-none focus-within:ring-3 focus-within:ring-ring/30",
                      mode === "read"
                        ? "border-brand-cyan-line bg-brand-cyan-soft/70"
                        : "border-border bg-background/50 hover:bg-muted/40"
                    )}
                  >
                    <input
                      type="radio"
                      name="mode"
                      value="read"
                      checked={mode === "read"}
                      onChange={() => {
                        setMode("read")
                        if (workspaceAllowsWrite) setPreferredReadOnly(true)
                      }}
                      className="sr-only"
                    />
                    <span
                      aria-hidden="true"
                      className={cn(
                        "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl border",
                        mode === "read"
                          ? "border-brand-cyan-line bg-brand-cyan text-brand-cyan-foreground"
                          : "border-border bg-muted text-muted-foreground"
                      )}
                    >
                      <EyeIcon className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1 space-y-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-foreground">
                          Read-only access
                        </span>
                        {!workspaceAllowsWrite ? (
                          <Badge
                            variant="outline"
                            className="border-brand-cyan-line bg-background/70 text-brand-cyan-ink"
                          >
                            Restricted
                          </Badge>
                        ) : null}
                      </span>
                      <span className="block text-xs leading-relaxed text-muted-foreground">
                        Read visible exams, subjects, syllabus topics, progress
                        summaries, and assessment listings only. Cannot create,
                        modify, or delete records.
                      </span>
                    </span>
                    <span
                      aria-hidden="true"
                      className={cn(
                        "mt-1 flex size-5 shrink-0 items-center justify-center rounded-full border",
                        mode === "read"
                          ? "border-brand-cyan bg-brand-cyan text-brand-cyan-foreground"
                          : "border-input bg-background"
                      )}
                    >
                      {mode === "read" ? (
                        <CheckIcon className="size-3" strokeWidth={3} />
                      ) : null}
                    </span>
                  </label>
                </div>
              </fieldset>
            </FieldGroup>
          ) : null}

          {/* Requested Account Permissions (OIDC scopes) */}
          {consent.requestedScopes.length > 0 ? (
            <Collapsible open={scopesOpen} onOpenChange={setScopesOpen}>
              <div className="rounded-2xl border border-border/80 bg-background/40">
                <CollapsibleTrigger className="flex min-h-11 w-full items-center justify-between gap-3 rounded-2xl px-4 py-2.5 text-left text-sm font-medium text-foreground outline-none hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/30">
                  <span>
                    Requested account permissions ({consent.requestedScopes.length})
                  </span>
                  <ChevronDownIcon
                    aria-hidden="true"
                    className={cn(
                      "size-4 shrink-0 text-muted-foreground transition-transform duration-150",
                      scopesOpen && "rotate-180"
                    )}
                  />
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <ul className="space-y-2 border-t border-border/70 px-4 py-3 text-xs text-muted-foreground">
                    {consent.requestedScopes.map((scope) => (
                      <li key={scope} className="flex items-start gap-2">
                        <span
                          aria-hidden="true"
                          className="mt-1.5 size-1.5 shrink-0 rounded-full bg-brand-cyan"
                        />
                        <span className="min-w-0 wrap-anywhere">
                          <span className="text-foreground">
                            {SCOPE_DESCRIPTIONS.get(scope) ?? scope}
                          </span>{" "}
                          {SCOPE_DESCRIPTIONS.has(scope) ? (
                            <span className="font-mono text-[11px] text-muted-foreground">
                              ({scope})
                            </span>
                          ) : null}
                        </span>
                      </li>
                    ))}
                  </ul>
                </CollapsibleContent>
              </div>
            </Collapsible>
          ) : null}

          {/* Revocation note & action buttons */}
          <div className="space-y-4 border-t border-border/80 pt-4">
            <p className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
              <KeyRoundIcon
                className="mt-0.5 size-3.5 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <span>
                You can revoke this application&apos;s access at any time from{" "}
                <strong className="font-medium text-foreground">
                  Settings → AI Connections
                </strong>
                .
              </span>
            </p>

            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-end">
              <Button
                type="submit"
                variant="outline"
                name="decision"
                value="deny"
                formNoValidate
                disabled={isPending}
                className="min-h-11 w-full sm:w-auto sm:min-w-28"
              >
                {activePending === "deny" ? (
                  <>
                    <Spinner data-icon="inline-start" />
                    Denying…
                  </>
                ) : (
                  "Deny"
                )}
              </Button>
              <Button
                type="submit"
                name="decision"
                value="approve"
                disabled={isPending || !canSubmitApprove}
                className="min-h-11 w-full sm:w-auto sm:min-w-36"
              >
                {activePending === "approve" ? (
                  <>
                    <Spinner data-icon="inline-start" />
                    Allowing access…
                  </>
                ) : (
                  "Allow access"
                )}
              </Button>
            </div>
          </div>
        </form>
      </div>
    </section>
  )
}
