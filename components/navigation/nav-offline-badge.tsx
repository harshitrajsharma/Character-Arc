"use client"

import { useSyncExternalStore } from "react"
import { WifiOffIcon } from "lucide-react"

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

type NavOfflineBadgeProps = {
  className?: string
}

export function subscribeOfflineStatus(callback: () => void) {
  window.addEventListener("online", callback)
  window.addEventListener("offline", callback)
  return () => {
    window.removeEventListener("online", callback)
    window.removeEventListener("offline", callback)
  }
}

export function getOfflineSnapshot(): boolean {
  return typeof navigator !== "undefined" ? !navigator.onLine : false
}

export function NavOfflineBadgeView({ className }: NavOfflineBadgeProps) {
  return (
    <Tooltip>
      <TooltipTrigger
        type="button"
        data-nav-status=""
        role="status"
        aria-live="polite"
        aria-label="You are offline"
        className={cn(
          "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-md px-1.5 text-xs font-medium text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-brand-neon-line md:min-h-9",
          className
        )}
      >
        <span className="inline-flex items-center gap-1 rounded-full border border-border/80 bg-muted/50 px-2 py-0.5">
          <WifiOffIcon className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">Offline</span>
        </span>
      </TooltipTrigger>
      <TooltipContent side="bottom">
        You&apos;re offline. Reconnect to sync your progress.
      </TooltipContent>
    </Tooltip>
  )
}

export function NavOfflineBadge({ className }: NavOfflineBadgeProps) {
  const isOffline = useSyncExternalStore(
    subscribeOfflineStatus,
    getOfflineSnapshot,
    () => false
  )

  if (!isOffline) return null

  return <NavOfflineBadgeView className={className} />
}
