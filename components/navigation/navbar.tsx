"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"

import { CharacterArcLogo } from "@/components/brand/character-arc-logo"

import { NavbarAccountMenu } from "./navbar-account-menu"
import {
  resolveNavigationWorkspace,
  type NavbarDestinationKey,
  type NavbarUser,
} from "./navbar-data"
import { NavbarNotifications } from "./navbar-notifications"
import { NavbarPrimaryLinks } from "./navbar-primary-links"
import {
  NavbarBreadcrumbs,
  resolvePathnameBreadcrumbs,
} from "./navbar-breadcrumbs"
import { useBreadcrumb } from "./breadcrumb-context"
import { NavbarSearch } from "./navbar-search"
import { NavClock } from "./nav-clock"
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

  const resolvedBreadcrumbs =
    breadcrumbs ?? resolvePathnameBreadcrumbs(pathname, primaryWorkspaceSlug)

  return (
    <header className="fixed inset-x-0 top-0 z-30 w-full bg-transparent backdrop-blur-xl">
      {user ? <NavbarDayBackdrop /> : null}
      <div className="flex h-15 items-center gap-2 px-4 md:gap-14">
        <Link
          href={homeHref}
          className="min-w-0 justify-self-start rounded-md outline-none focus-visible:ring-3 focus-visible:ring-brand-neon-line"
          aria-label={user ? "Character Arc workspace" : "Character Arc home"}
        >
          <CharacterArcLogo />
        </Link>

        {user ? (
          <div className="hidden min-w-0 items-center justify-start md:flex xl:pointer-events-none xl:absolute xl:inset-y-0 xl:left-1/2 xl:w-full xl:max-w-6xl xl:-translate-x-1/2 xl:px-16">
            <div className="pointer-events-auto min-w-0">
              {resolvedBreadcrumbs?.segments.length ? (
                <NavbarBreadcrumbs
                  pathname={pathname}
                  state={resolvedBreadcrumbs}
                />
              ) : (
                <NavbarPrimaryLinks
                  active={active}
                  workspaceSlug={primaryWorkspaceSlug}
                />
              )}
            </div>
          </div>
        ) : null}

        <div className="ml-auto flex min-w-0 items-center gap-1 text-muted-foreground">
          <NavClock />
          {user ? (
            <>
              <NavbarSearch memberships={memberships} />
              <NavbarNotifications />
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

          <DayPulse />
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
      className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-40 w-full transition-opacity duration-700 ease-out motion-reduce:transition-none"
      style={{
        opacity: now ? 1 : 0,
        background: `linear-gradient(180deg,
          color-mix(in oklch, ${phase.cssVar} 20%, transparent) 0%,
          color-mix(in oklch, ${phase.accentCssVar} 10%, transparent) 45%,
          transparent 100%)`,
      }}
    />
  )
}
