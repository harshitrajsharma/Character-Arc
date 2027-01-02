"use client"

import { useEffect, useState, type CSSProperties } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"

import { CharacterArcMark } from "@/components/brand/character-arc-logo"

import { NavbarAccountMenu } from "./navbar-account-menu"
import {
  resolveNavigationWorkspace,
  type NavbarDestinationKey,
  type NavbarUser,
} from "./navbar-data"
// Notification bell hidden in top navbar while keeping component intact.
// import { NavbarNotifications } from "./navbar-notifications"
import { NavbarPrimaryLinks } from "./navbar-primary-links"
import { NavbarBreadcrumbs } from "./navbar-breadcrumbs"
import { useBreadcrumb } from "./breadcrumb-context"
import { NavbarSearch } from "./navbar-search"
import { NavClock } from "./nav-clock"
import { NavOfflineBadge } from "./nav-offline-badge"
import { DayPulse } from "./day-pulse"
import { dayProgress, getDayPhase } from "./day-phase"

import type { getAppShellData } from "@/lib/workspaces/workspace-access"

type AppShellData = NonNullable<Awaited<ReturnType<typeof getAppShellData>>>

type NavbarProps = {
  user?: NavbarUser
  memberships?: AppShellData
}

export function Navbar({ user, memberships }: NavbarProps) {
  const pathname = usePathname()
  const breadcrumbs = useBreadcrumb()
  const primaryWorkspaceSlug = resolveNavigationWorkspace(
    pathname,
    memberships ?? []
  )?.slug

  const active: NavbarDestinationKey =
    pathname === "/tools" || pathname.startsWith("/tools/")
      ? "tools"
      : "workspace"
  const homeHref = user
    ? primaryWorkspaceSlug
      ? `/workspace/${encodeURIComponent(primaryWorkspaceSlug)}`
      : "/workspace"
    : "/"

  return (
    <header className="glass-material fixed inset-x-0 top-0 z-30 w-full bg-transparent backdrop-blur-xl">
      {user ? <NavbarDayBackdrop /> : null}
      <div className="flex h-15 min-w-0 items-center gap-2 px-[min(1rem,4vw)] max-md:flex-wrap max-md:content-center max-md:gap-y-0 md:gap-3 md:px-4 lg:gap-6 xl:gap-14">
        <Link
          href={homeHref}
          className="inline-flex shrink-0 items-center justify-self-start rounded-md outline-none focus-visible:ring-3 focus-visible:ring-brand-neon-line"
          aria-label={user ? "Character Arc workspace" : "Character Arc home"}
        >
          <CharacterArcMark className="size-8" />
        </Link>

        {user ? (
          <div className="hidden min-w-0 items-center justify-start md:flex xl:pointer-events-none xl:absolute xl:inset-y-0 xl:left-1/2 xl:w-full xl:max-w-6xl xl:-translate-x-1/2 xl:px-16">
            <div className="pointer-events-auto min-w-0">
              {breadcrumbs?.segments.length ? (
                <NavbarBreadcrumbs pathname={pathname} state={breadcrumbs} />
              ) : (
                <NavbarPrimaryLinks
                  active={active}
                  workspaceSlug={primaryWorkspaceSlug}
                />
              )}
            </div>
          </div>
        ) : null}

        <div className="ml-auto flex max-w-full min-w-0 items-center gap-1 text-muted-foreground max-md:shrink-0 max-md:[&>button:not([data-nav-clock]):not([data-nav-status])]:max-w-[12vw]">
          <NavOfflineBadge />
          <NavClock className="min-w-0 md:shrink-0" />
          {user ? (
            <>
              <NavbarSearch memberships={memberships} />
              {/* <NavbarNotifications /> */}
              <NavbarAccountMenu
                user={user}
                workspaceSlug={primaryWorkspaceSlug}
              />
            </>
          ) : null}

          <span
            aria-hidden="true"
            className="mx-2 hidden h-7 w-px bg-border md:block"
          />

          <DayPulse className="md:w-24 lg:w-40" />
        </div>
      </div>
    </header>
  )
}

function NavbarDayBackdrop() {
  const [now, setNow] = useState<Date | null>(null)

  useEffect(() => {
    const update = () => setNow(new Date())
    update()
    const interval = window.setInterval(update, 60_000)
    return () => window.clearInterval(interval)
  }, [])

  const phase = getDayPhase(now ? dayProgress(now) : 0)

  return (
    <div
      aria-hidden="true"
      className={[
        "pointer-events-none absolute inset-x-0 top-0 -z-10 h-60 w-full",
        "transition-opacity duration-700 ease-out motion-reduce:transition-none",
        "[--navbar-start-mix:40%] [--navbar-end-mix:20%]",
        "dark:[--navbar-start-mix:20%] dark:[--navbar-end-mix:10%]",
        "[background:linear-gradient(180deg,color-mix(in_oklch,var(--navbar-start)_var(--navbar-start-mix),transparent)_0%,color-mix(in_oklch,var(--navbar-end)_var(--navbar-end-mix),transparent)_45%,transparent_100%)]",
        now ? "opacity-100" : "opacity-0",
      ].join(" ")}
      style={{
        "--navbar-start": phase.cssVar,
        "--navbar-end": phase.accentCssVar,
      } as CSSProperties}
    />
  )
}
