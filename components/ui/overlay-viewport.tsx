"use client"

import type { ComponentProps } from "react"

import { cn } from "@/lib/utils"

/** Track keyboard insets only while the portaled surface is mounted. */
export function trackOverlayViewport(element: HTMLDivElement | null) {
  if (!element) return
  const viewport = window.visualViewport
  if (!viewport) return

  let frame = 0

  const update = () => {
    frame = 0

    // During pinch zoom the browser owns viewport panning and coordinate mapping.
    if (Math.abs(viewport.scale - 1) > 0.01 || viewport.height <= 0) {
      element.style.removeProperty("--overlay-viewport-top")
      element.style.removeProperty("--overlay-viewport-height")
      return
    }

    element.style.setProperty(
      "--overlay-viewport-top",
      `${viewport.offsetTop}px`
    )
    element.style.setProperty(
      "--overlay-viewport-height",
      `${viewport.height}px`
    )
  }

  function scheduleUpdate() {
    if (!frame) frame = window.requestAnimationFrame(update)
  }

  update()
  viewport.addEventListener("resize", scheduleUpdate)
  viewport.addEventListener("scroll", scheduleUpdate)

  return () => {
    window.cancelAnimationFrame(frame)
    viewport.removeEventListener("resize", scheduleUpdate)
    viewport.removeEventListener("scroll", scheduleUpdate)
  }
}

export function OverlayViewport({
  className,
  ...props
}: ComponentProps<"div">) {
  return (
    <div
      ref={trackOverlayViewport}
      data-slot="overlay-viewport"
      className={cn("overlay-viewport", className)}
      {...props}
    />
  )
}

export function OverlayBody({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="overlay-body"
      className={cn(
        "min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain",
        className
      )}
      {...props}
    />
  )
}
