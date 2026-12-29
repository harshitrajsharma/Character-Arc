"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { MenuIcon, SearchIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { Sheet, SheetTrigger } from "@/components/ui/sheet"
import type { getAppShellData } from "@/lib/workspaces/workspace-access"
import { MobileNavSheetContent } from "./mobile-nav-sheet"
import { NavigationLinkFeedback } from "./navigation-link-feedback"
import {
  type NavbarDestinationKey,
  type NavbarUser,
  getLearningDestinations,
  isNavbarDestinationActive,
  resolveNavigationWorkspace,
} from "./navbar-data"

type AppShellData = NonNullable<Awaited<ReturnType<typeof getAppShellData>>>

type MobileBottomBarProps = {
  user?: NavbarUser
  memberships?: AppShellData
}

export const MOBILE_TAB_LABELS: Record<NavbarDestinationKey, string> = {
  workspace: "Home",
  "exam-prep": "Exams",
  assessments: "Tests",
  tools: "Tools",
}

/** Hide the floating dock on focused editors with their own sticky bottom actions. */
export function isFocusedMobileEditorRoute(pathname: string): boolean {
  return (
    /^\/workspace\/[^/]+\/assessments\/new\/?$/.test(pathname) ||
    /^\/workspace\/[^/]+\/assessments\/[^/]+\/edit\/?$/.test(pathname) ||
    /^\/workspace\/[^/]+\/assessments\/practice\/[^/]+\/?$/.test(pathname)
  )
}

const dockSlot =
  "relative z-10 flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 overflow-hidden rounded-full px-1 text-[11px] leading-none font-medium outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-safe:transition-[color,scale] motion-safe:active:scale-[0.97] motion-reduce:transition-none"

export function MobileBottomBar({ user, memberships }: MobileBottomBarProps) {
  const pathname = usePathname()
  const [openPath, setOpenPath] = React.useState<string | null>(null)

  if (isFocusedMobileEditorRoute(pathname)) {
    return null
  }

  const drawerOpen = openPath === pathname
  const primaryWorkspace = resolveNavigationWorkspace(
    pathname,
    memberships ?? []
  )
  const currentSlug = primaryWorkspace?.slug
  const installedKeys =
    primaryWorkspace?.installations.map(
      (installation) => installation.toolDefinition.key
    ) ?? []
  const destinations = getLearningDestinations(currentSlug, installedKeys)
  const slotCount = destinations.length + 1
  const activeTabIndex = drawerOpen
    ? destinations.length
    : destinations.findIndex((item) => isNavbarDestinationActive(pathname, item))

  return (
    <div
      data-mobile-nav-root=""
      className="fixed right-[max(0.75rem,env(safe-area-inset-right))] bottom-[calc(0.625rem+env(safe-area-inset-bottom))] left-[max(0.75rem,env(safe-area-inset-left))] z-40 mx-auto flex max-w-md items-center gap-2 md:hidden"
    >
      <nav
        aria-label="Mobile Navigation"
        className="mobile-nav-glass flex h-14 min-w-0 flex-1 items-center rounded-full p-1"
      >
        <div
          className="relative grid h-full flex-1 items-center"
          style={{ gridTemplateColumns: `repeat(${slotCount}, minmax(0, 1fr))` }}
        >
          {activeTabIndex >= 0 ? (
            <span
              aria-hidden="true"
              data-mobile-nav-indicator=""
              className="pointer-events-none absolute inset-y-0 left-0 rounded-full bg-foreground/10 shadow-xs inset-shadow-[0_1px_0_0_var(--background)] transition-transform duration-200 ease-out motion-reduce:transition-none forced-colors:border forced-colors:border-solid forced-colors:border-[Highlight]"
              style={{
                width: `${100 / slotCount}%`,
                transform: `translateX(${activeTabIndex * 100}%)`,
              }}
            />
          ) : null}

          {destinations.map((item) => {
            const Icon = item.icon
            const active = !drawerOpen && isNavbarDestinationActive(pathname, item)
            return (
              <Link
                key={item.key}
                href={item.href}
                aria-current={
                  active
                    ? pathname === item.href && item.key !== "assessments"
                      ? "page"
                      : "location"
                    : undefined
                }
                className={cn(
                  dockSlot,
                  active
                    ? "font-semibold text-foreground"
                    : "text-muted-foreground"
                )}
              >
                <Icon
                  className="size-4.5 shrink-0"
                  strokeWidth={active ? 2.25 : 1.75}
                  aria-hidden="true"
                />
                <span className="max-w-full truncate text-[11px] leading-none whitespace-nowrap">
                  {MOBILE_TAB_LABELS[item.key]}
                </span>
                <NavigationLinkFeedback />
              </Link>
            )
          })}

          <Sheet
            open={drawerOpen}
            onOpenChange={(next) => setOpenPath(next ? pathname : null)}
          >
            <SheetTrigger
              className={cn(
                dockSlot,
                "cursor-pointer",
                drawerOpen
                  ? "font-semibold text-foreground"
                  : "text-muted-foreground"
              )}
            >
              <MenuIcon
                className="size-4.5 shrink-0"
                strokeWidth={drawerOpen ? 2.25 : 1.75}
                aria-hidden="true"
              />
              <span className="max-w-full truncate text-[11px] leading-none whitespace-nowrap">
                Menu
              </span>
            </SheetTrigger>

            <MobileNavSheetContent
              user={user}
              memberships={memberships}
              currentSlug={currentSlug}
              pathname={pathname}
              hasMockTests={Boolean(
                currentSlug && installedKeys.includes("core.mock-tests")
              )}
              onClose={() => setOpenPath(null)}
            />
          </Sheet>
        </div>
      </nav>

      <button
        type="button"
        aria-label="Open quick search"
        onClick={() =>
          window.dispatchEvent(new CustomEvent("character-arc:open-search"))
        }
        className="mobile-nav-glass flex size-14 shrink-0 cursor-pointer items-center justify-center rounded-full text-foreground outline-none hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-safe:transition-[background-color,scale] motion-safe:active:scale-95 motion-reduce:transition-none"
      >
        <SearchIcon className="size-5" aria-hidden="true" />
      </button>
    </div>
  )
}
