"use client"

import { useSyncExternalStore } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { CheckCircle2Icon, HomeIcon, RefreshCwIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"

function subscribeOnlineStatus(callback: () => void) {
  window.addEventListener("online", callback)
  window.addEventListener("offline", callback)
  return () => {
    window.removeEventListener("online", callback)
    window.removeEventListener("offline", callback)
  }
}

export function resolveOfflineRetryAction(
  pathname: string
): { type: "navigate"; href: string } | { type: "reload" } {
  if (pathname === "/offline") {
    return { type: "navigate", href: "/workspace" }
  }
  return { type: "reload" }
}

export function OfflineRetryActions() {
  const router = useRouter()
  const isOnline = useSyncExternalStore(
    subscribeOnlineStatus,
    () => navigator.onLine,
    () => false
  )

  function handleRetry() {
    if (typeof window === "undefined") return
    const action = resolveOfflineRetryAction(window.location.pathname)
    if (action.type === "navigate") {
      router.push(action.href)
      return
    }
    window.location.reload()
  }

  return (
    <div className="space-y-4">
      {isOnline ? (
        <div className="flex justify-center">
          <Badge
            role="status"
            aria-live="polite"
            variant="outline"
            className="gap-1.5 border-success-line bg-success-soft text-success-ink"
          >
            <CheckCircle2Icon className="size-3.5" aria-hidden="true" />
            Connection restored
          </Badge>
        </div>
      ) : null}

      <div className="flex flex-col items-center justify-center gap-2 sm:flex-row">
        <Button type="button" onClick={handleRetry} className="w-full sm:w-auto">
          <RefreshCwIcon data-icon="inline-start" aria-hidden="true" />
          Retry Connection
        </Button>
        <Button
          variant="ghost"
          render={<Link href="/" />}
          className="w-full sm:w-auto"
        >
          <HomeIcon data-icon="inline-start" aria-hidden="true" />
          Go to Home
        </Button>
      </div>
    </div>
  )
}
