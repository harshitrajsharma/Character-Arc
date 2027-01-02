"use client"

import { useEffect, useState, useSyncExternalStore, type CSSProperties } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"

import { CharacterArcMark } from "@/components/brand/character-arc-logo"
import { useOptionalSidebar } from "@/components/ui/sidebar"
import { cn } from "@/lib/utils"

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

const SCROLL_BLUR_THRESHOLD_PX = 8

function subscribeToWindowScroll(onChange: () => void) {
  window.addEventListener("scroll", onChange, { passive: true })
  return () => window.removeEventListener("scroll", onChange)
}

function getIsScrolledSnapshot() {
  return window.scrollY > SCROLL_BLUR_THRESHOLD_PX
}

function getServerIsScrolledSnapshot() {
  return false
}

export function Navbar({ user, memberships }: NavbarProps) {
  const pathname = usePathname()
  const breadcrumbs = useBreadcrumb()
  const sidebar = useOptionalSidebar()
  const isScrolled = useSyncExternalStore(
    subscribeToWindowScroll,
    getIsScrolledSnapshot,
    getServerIsScrolledSnapshot
  )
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
  const desktopOffsetClass = user
    ? sidebar?.state === "expanded" && !sidebar.isTablet
      ? "md:left-(--sidebar-width)"
      : "md:left-(--sidebar-width-icon)"
    : "left-0"

  return (
    <>
      <div
        aria-hidden="true"
        data-navbar-blur-veil=""
        className={cn(
          "pointer-events-none fixed inset-x-0 top-0 z-20 h-20 bg-transparent transition-opacity duration-200 ease-out motion-reduce:transition-none [mask-image:linear-gradient(to_bottom,black_55%,transparent_100%)] [-webkit-mask-image:linear-gradient(to_bottom,black_55%,transparent_100%)]",
          isScrolled
            ? "opacity-100 backdrop-blur-xl"
            : "opacity-0 backdrop-blur-none"
        )}
      />
      <header
        className={cn(
          "fixed top-0 right-0 left-0 z-30 h-15 border-0 bg-transparent shadow-none transition-[left] duration-200 ease-linear motion-reduce:transition-none",
          desktopOffsetClass
        )}
      >
      <div
        className={cn(
          "flex h-full min-w-0 items-center gap-2 px-[min(1rem,4vw)] max-md:flex-wrap max-md:content-center max-md:gap-y-0 md:gap-3 lg:gap-6",
          user ? "md:px-0" : "md:px-4"
        )}
      >
        <Link
          href={homeHref}
          className={cn(
            "inline-flex shrink-0 items-center justify-self-start rounded-md outline-none focus-visible:ring-3 focus-visible:ring-brand-neon-line",
            user && "md:hidden"
          )}
          aria-label={user ? "Character Arc workspace" : "Character Arc home"}
        >
          <CharacterArcMark className="size-8" />
        </Link>

        {user ? (
          <div
            className={cn(
              "hidden min-w-0 flex-1 items-center justify-start md:flex md:pl-[calc(max(0px,_(100%_-_72rem)_/_2)_+_1.5rem)]",
              breadcrumbs?.segments.length
                ? "xl:pl-[calc(max(0px,_(100%_-_72rem)_/_2)_+_2.5rem)]"
                : "lg:pl-[calc(max(0px,_(100%_-_72rem)_/_2)_+_2rem)]"
            )}
          >
            <div className="min-w-0 max-w-full">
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

        <div
          className={cn(
            "ml-auto flex max-w-full min-w-0 items-center gap-1 text-muted-foreground max-md:shrink-0 md:shrink-0 max-md:[&>button:not([data-nav-clock]):not([data-nav-status])]:max-w-[12vw]",
            user && "md:pr-4"
          )}
        >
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
    </>
  )
}

export function NavbarDayBackdrop() {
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
        "pointer-events-none fixed inset-x-0 top-0 -z-10 h-60 w-full",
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
