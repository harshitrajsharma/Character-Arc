"use client"

import { useEffect, useRef, useState, useTransition } from "react"
import Link from "next/link"
import { CircleAlertIcon, RotateCcwIcon, WifiOffIcon } from "lucide-react"

import { BreadcrumbUnavailable } from "@/components/navigation/breadcrumb-context"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

const CHUNK_ERROR_PATTERN =
  /Loading chunk|Failed to fetch dynamically imported module|Importing a module script failed/i

export const RETRY_SAFETY_TIMEOUT_MS = 4000

export type RouteErrorBoundaryProps = {
  error?: Error & { digest?: string }
  retry?: () => void
  unstable_retry?: () => void
  reset?: () => void
}

export function resolveRouteRetry(
  props: Pick<RouteErrorBoundaryProps, "retry" | "unstable_retry">
): (() => void) | undefined {
  return props.retry ?? props.unstable_retry
}

export function isChunkLoadError(error?: Error | null): boolean {
  if (!error) return false
  if (error.name === "ChunkLoadError") return true
  return CHUNK_ERROR_PATTERN.test(error.message ?? "")
}

export function shouldHardReloadOnRetry(args: {
  error?: Error | null
  onRetry?: () => void
  retryAttempts: number
}): boolean {
  return (
    isChunkLoadError(args.error) || !args.onRetry || args.retryAttempts >= 1
  )
}

export type RouteErrorViewProps = {
  error?: Error & { digest?: string }
  onRetry?: () => void
  title: string
  description: string
  secondaryAction?: { label: string; href: string }
  fullScreen?: boolean
  showBreadcrumbUnavailable?: boolean
}

export function RouteErrorView({
  error,
  onRetry,
  title,
  description,
  secondaryAction,
  fullScreen = false,
  showBreadcrumbUnavailable = true,
}: RouteErrorViewProps) {
  const [isOffline, setIsOffline] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? !navigator.onLine : false
  )
  const [retrying, setRetrying] = useState(false)
  const [retryAttempts, setRetryAttempts] = useState(0)
  const [offlineNote, setOfflineNote] = useState<string | null>(null)
  const [, startTransition] = useTransition()
  const wasOfflineRef = useRef(isOffline)
  const autoRetriedRef = useRef(false)
  const safetyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (error) {
      console.error(error)
    }
  }, [error])

  useEffect(() => {
    return () => {
      if (safetyTimerRef.current) {
        clearTimeout(safetyTimerRef.current)
      }
    }
  }, [])

  useEffect(() => {
    if (typeof window === "undefined") return

    const syncInitial = () => {
      const offlineNow = !navigator.onLine
      setIsOffline(offlineNow)
      wasOfflineRef.current = offlineNow
    }
    syncInitial()

    const handleOffline = () => {
      wasOfflineRef.current = true
      setIsOffline(true)
      setRetrying(false)
    }

    const handleOnline = () => {
      setIsOffline(false)
      setOfflineNote(null)
      if (wasOfflineRef.current && !autoRetriedRef.current) {
        autoRetriedRef.current = true
        wasOfflineRef.current = false
        if (isChunkLoadError(error) || !onRetry) {
          window.location.reload()
          return
        }
        setRetrying(true)
        setRetryAttempts((count) => count + 1)
        startTransition(() => {
          onRetry()
        })
        if (safetyTimerRef.current) clearTimeout(safetyTimerRef.current)
        safetyTimerRef.current = setTimeout(
          () => setRetrying(false),
          RETRY_SAFETY_TIMEOUT_MS
        )
      }
    }

    window.addEventListener("offline", handleOffline)
    window.addEventListener("online", handleOnline)
    return () => {
      window.removeEventListener("offline", handleOffline)
      window.removeEventListener("online", handleOnline)
    }
  }, [error, onRetry, startTransition])

  function handleRetry() {
    const offlineNow =
      isOffline || (typeof navigator !== "undefined" && !navigator.onLine)
    if (offlineNow) {
      setIsOffline(true)
      setRetrying(false)
      setOfflineNote("Still offline — reconnect and try again.")
      return
    }

    setOfflineNote(null)
    setRetrying(true)

    if (shouldHardReloadOnRetry({ error, onRetry, retryAttempts })) {
      window.location.reload()
      return
    }

    setRetryAttempts((count) => count + 1)
    startTransition(() => {
      onRetry?.()
    })
    if (safetyTimerRef.current) clearTimeout(safetyTimerRef.current)
    safetyTimerRef.current = setTimeout(
      () => setRetrying(false),
      RETRY_SAFETY_TIMEOUT_MS
    )
  }

  const displayTitle = isOffline ? "You're offline" : title
  const displayDescription = isOffline
    ? "Reconnect to the internet to load this section. Your saved work is safe."
    : description

  return (
    <main
      className={cn(
        fullScreen
          ? "flex min-h-svh w-full flex-col items-center justify-center bg-background px-4 py-16"
          : "mx-auto flex w-full max-w-lg items-center justify-center px-4 py-16 sm:px-6"
      )}
    >
      {showBreadcrumbUnavailable ? <BreadcrumbUnavailable /> : null}
      <div className="w-full max-w-md rounded-3xl border border-border bg-card p-8 text-center shadow-xs">
        <div
          className={cn(
            "mx-auto flex size-12 items-center justify-center rounded-2xl",
            isOffline
              ? "bg-brand-amber-soft text-brand-amber-ink"
              : "bg-muted text-muted-foreground"
          )}
        >
          {isOffline ? (
            <WifiOffIcon className="size-6" aria-hidden="true" />
          ) : (
            <CircleAlertIcon className="size-6" aria-hidden="true" />
          )}
        </div>
        <h1 className="mt-5 font-heading text-xl font-semibold tracking-tight text-foreground">
          {displayTitle}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          {displayDescription}
        </p>

        <div className="mt-6 flex flex-col items-center justify-center gap-2 sm:flex-row">
          <Button type="button" onClick={handleRetry} disabled={retrying}>
            <RotateCcwIcon
              data-icon="inline-start"
              className={cn(retrying && "animate-spin")}
              aria-hidden="true"
            />
            {retrying ? "Retrying…" : "Try again"}
          </Button>
          {secondaryAction ? (
            <Button
              variant="ghost"
              render={<Link href={secondaryAction.href} />}
            >
              {secondaryAction.label}
            </Button>
          ) : null}
        </div>

        {offlineNote ? (
          <p
            role="status"
            aria-live="polite"
            className="mt-3 text-xs font-medium text-brand-amber-ink"
          >
            {offlineNote}
          </p>
        ) : null}

        {retryAttempts >= 1 && !isOffline ? (
          <div className="mt-3">
            <Button
              type="button"
              variant="link"
              size="sm"
              onClick={() => window.location.reload()}
            >
              Reload page
            </Button>
          </div>
        ) : null}

        {error?.digest ? (
          <p className="mt-4 font-mono text-[11px] text-muted-foreground">
            Error ref: {error.digest}
          </p>
        ) : null}
      </div>
    </main>
  )
}
