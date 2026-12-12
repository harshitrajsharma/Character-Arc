"use client"

import { useLinkStatus } from "next/link"

export function NavigationLinkFeedback() {
  const { pending } = useLinkStatus()
  if (!pending) return null

  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 rounded-[inherit] bg-foreground/10 motion-safe:animate-pulse"
    />
  )
}
