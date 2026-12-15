import Link from "next/link"
import {
  AlertTriangleIcon,
  ArrowRightIcon,
  ClockAlertIcon,
  LogInIcon,
  RefreshCwIcon,
  ServerOffIcon,
  ShieldAlertIcon,
  UserXIcon,
} from "lucide-react"

import { buttonVariants } from "@/components/ui/button"
import {
  consentReturnPath,
  type McpConsentError,
} from "@/lib/mcp/oauth/consent-state"
import { parseAuthorizationId } from "@/lib/mcp/oauth/identifiers"
import { switchConsentAccount } from "@/lib/mcp/oauth/connection-actions"
import { SubmitButton } from "@/components/auth/submit-button"
import { cn } from "@/lib/utils"

function ErrorIcon({ code }: { code: McpConsentError["code"] }) {
  switch (code) {
    case "expired_request":
      return <ClockAlertIcon className="size-5" aria-hidden="true" />
    case "oauth_unavailable":
    case "provider_unavailable":
      return <ServerOffIcon className="size-5" aria-hidden="true" />
    case "auth_required":
      return <LogInIcon className="size-5" aria-hidden="true" />
    case "account_mismatch":
      return <UserXIcon className="size-5" aria-hidden="true" />
    case "permission_conflict":
      return <ShieldAlertIcon className="size-5" aria-hidden="true" />
    default:
      return <AlertTriangleIcon className="size-5" aria-hidden="true" />
  }
}

export function ConsentErrorView({
  error,
  authorizationId,
}: {
  error: McpConsentError
  authorizationId?: unknown
}) {
  const validAuthorizationId = parseAuthorizationId(authorizationId)
  const retryHref = validAuthorizationId
    ? consentReturnPath(validAuthorizationId)
    : "/integrations/consent"
  const loginHref = `/login?next=${encodeURIComponent(retryHref)}`

  const isUnavailable =
    error.code === "provider_unavailable" || error.code === "oauth_unavailable"

  return (
    <section
      aria-labelledby="consent-error-title"
      className="rounded-3xl border border-border bg-card/90 p-5 shadow-sm ring-1 ring-foreground/5 backdrop-blur-xl sm:p-7 dark:ring-foreground/10"
    >
      <div className="flex flex-col gap-5">
        <div className="flex items-start gap-3.5">
          <div
            className={cn(
              "flex size-11 shrink-0 items-center justify-center rounded-2xl border",
              isUnavailable
                ? "border-brand-amber-line bg-brand-amber-soft text-brand-amber-ink"
                : "border-destructive/25 bg-destructive/10 text-destructive"
            )}
          >
            <ErrorIcon code={error.code} />
          </div>
          <div className="min-w-0 space-y-1.5">
            <h1
              id="consent-error-title"
              className="font-heading text-xl leading-snug font-semibold tracking-tight text-foreground sm:text-2xl"
            >
              {error.title}
            </h1>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {error.message}
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-border/70 bg-surface-inset p-4 inset-shadow-recessed">
          <p className="text-xs font-medium text-foreground">What to do next</p>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            {error.recovery}
          </p>
        </div>

        <div className="flex flex-col gap-2.5 pt-1 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
          {error.code === "provider_unavailable" && validAuthorizationId ? (
            <a
              href={retryHref}
              className={cn(
                buttonVariants({ variant: "default" }),
                "min-h-11 w-full sm:w-auto"
              )}
            >
              <RefreshCwIcon data-icon="inline-start" aria-hidden="true" />
              Try again
            </a>
          ) : null}

          {error.code === "auth_required" ? (
            <Link
              href={loginHref}
              className={cn(
                buttonVariants({ variant: "default" }),
                "min-h-11 w-full sm:w-auto"
              )}
            >
              <LogInIcon data-icon="inline-start" aria-hidden="true" />
              Sign in to continue
            </Link>
          ) : null}

          {error.code === "account_mismatch" && validAuthorizationId ? (
            <form
              action={switchConsentAccount.bind(null, validAuthorizationId)}
              className="w-full sm:w-auto"
            >
              <SubmitButton
                variant="default"
                className="min-h-11 w-full sm:w-auto"
                pendingLabel="Switching account..."
              >
                <LogInIcon data-icon="inline-start" aria-hidden="true" />
                Switch account
              </SubmitButton>
            </form>
          ) : null}

          <Link
            href="/workspace"
            className={cn(
              buttonVariants({
                variant:
                  error.code === "provider_unavailable" ||
                  error.code === "auth_required" ||
                  error.code === "account_mismatch"
                    ? "outline"
                    : "default",
              }),
              "min-h-11 w-full sm:w-auto"
            )}
          >
            Go to Workspace
            <ArrowRightIcon data-icon="inline-end" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  )
}
