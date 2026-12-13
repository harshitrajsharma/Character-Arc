"use client"

import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"
import { motion, useReducedMotion } from "motion/react"

import { cn } from "@/lib/utils"
import { BreadcrumbLink } from "./breadcrumb-link"
import {
  segmentIdentity,
  type BreadcrumbPresentation,
  type BreadcrumbSegment,
} from "./breadcrumb-model"
import { NavigationLinkFeedback } from "./navigation-link-feedback"

export function NavbarBreadcrumbs({
  pathname,
  state,
}: {
  pathname: string
  state: BreadcrumbPresentation
}) {
  const reduceMotion = useReducedMotion()
  const { segments, backHref, backLabel = "Go back", phase } = state
  const pending = phase === "loading" || phase === "anticipated"

  return (
    <motion.nav
      aria-label="Breadcrumb"
      aria-busy={pending || undefined}
      data-breadcrumb-phase={phase}
      layout={reduceMotion ? false : "size"}
      transition={{ duration: reduceMotion ? 0 : 0.18, ease: "easeOut" }}
      className="glass-material relative flex max-w-[52vw] min-w-0 items-center gap-1.5 rounded-full border border-border/40 bg-background/50 p-1 shadow-2xs backdrop-blur-md xl:max-w-[58vw]"
    >
      {backHref ? (
        <BreadcrumbLink
          href={backHref}
          aria-label={backLabel}
          className="group relative flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronLeftIcon className="size-3.5" aria-hidden="true" />
          <NavigationLinkFeedback />
        </BreadcrumbLink>
      ) : null}

      <ol className="relative flex min-w-0 items-center gap-1">
        {segments.map((segment, index) => {
          const last = index === segments.length - 1
          return (
            <li
              key={segmentIdentity(pathname, segment)}
              className="flex min-w-0 items-center gap-1"
            >
              {index > 0 && (
                <ChevronRightIcon
                  className="size-3 shrink-0 text-muted-foreground/40"
                  aria-hidden="true"
                />
              )}
              <BreadcrumbLabel
                segment={segment}
                active={last}
                current={last && phase === "resolved"}
                loading={last && phase === "loading"}
              />
            </li>
          )
        })}
      </ol>
    </motion.nav>
  )
}

function BreadcrumbLabel({
  segment,
  active,
  current,
  loading,
}: {
  segment: BreadcrumbSegment
  active: boolean
  current: boolean
  loading: boolean
}) {
  const className = cn(
    "flex min-w-0 items-center gap-1 truncate rounded-full px-2.5 py-1 text-xs transition-colors select-none motion-reduce:transition-none",
    active
      ? "max-w-36 bg-foreground/10 font-semibold text-foreground shadow-xs sm:max-w-56 md:max-w-64 dark:bg-foreground/15"
      : "group relative max-w-40 font-medium text-muted-foreground hover:bg-foreground/5 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
  )
  const label = (
    <span
      key={segment.label}
      className="truncate motion-safe:animate-in motion-safe:duration-150 motion-safe:fade-in"
    >
      {segment.label}
    </span>
  )

  if (!segment.href) {
    return (
      <span
        title={segment.label}
        className={className}
        role={loading ? "status" : undefined}
      >
        {label}
      </span>
    )
  }
  return (
    <BreadcrumbLink
      href={segment.href}
      onNavigate={active ? (event) => event.preventDefault() : undefined}
      aria-current={current ? "page" : undefined}
      aria-disabled={active || undefined}
      tabIndex={active ? -1 : undefined}
      title={segment.label}
      className={cn(className, active && "pointer-events-none")}
    >
      {label}
      {!active && <NavigationLinkFeedback />}
    </BreadcrumbLink>
  )
}
