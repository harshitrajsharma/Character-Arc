"use client"

import * as React from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { useTheme } from "next-themes"
import {
  BuildingIcon,
  ChevronRightIcon,
  LogOutIcon,
  MoonIcon,
  SettingsIcon,
  SunIcon,
  UserIcon,
  WrenchIcon,
} from "lucide-react"

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import {
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Spinner } from "@/components/ui/spinner"
import {
  getAssessmentDestination,
  getAssessmentLibraryLinks,
} from "@/components/sidebar/assessment-navigation"
import { useSettings } from "@/components/settings/settings-provider"
import { signOut } from "@/lib/auth/actions"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import { mapToolIcon } from "@/lib/tools/presentation"
import type { getAppShellData } from "@/lib/workspaces/workspace-access"
import { cn } from "@/lib/utils"
import type { NavbarUser } from "./navbar-data"
import { NavigationLinkFeedback } from "./navigation-link-feedback"

type AppShellData = NonNullable<Awaited<ReturnType<typeof getAppShellData>>>
type AppShellInstallation = AppShellData[number]["installations"][number]

type QuickToolsGridProps = {
  slug?: string
  pathname: string
  tab?: string | null
  hasMockTests: boolean
  onNavigate: () => void
}

const tileBase =
  "relative flex min-h-11 min-w-0 items-center gap-2 overflow-hidden rounded-xl border border-border/50 bg-background/50 px-3 py-2 text-xs font-medium text-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"

function QuickToolsGrid({
  slug,
  pathname,
  tab = null,
  hasMockTests,
  onNavigate,
}: QuickToolsGridProps) {
  const home = slug ? workspaceRoutes.mockTests.home(slug) : null
  const current =
    slug && home && hasMockTests
      ? getAssessmentDestination(pathname, home, tab)
      : null
  const libraryLinks =
    slug && hasMockTests ? getAssessmentLibraryLinks(slug) : []

  return (
    <nav
      aria-label="Quick tools and library"
      className="space-y-2 border-t border-border/40 py-3"
    >
      <p className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
        Quick tools
      </p>
      <div className="grid grid-cols-2 gap-2">
        {libraryLinks.map((item) => {
          const active = current === item.key
          return (
            <Link
              key={item.key}
              href={item.url}
              prefetch={false}
              onNavigate={onNavigate}
              aria-current={
                active
                  ? pathname === home || pathname === item.url
                    ? "page"
                    : "location"
                  : undefined
              }
              className={cn(
                tileBase,
                active &&
                  "border-foreground/20 bg-accent font-semibold text-accent-foreground"
              )}
            >
              <item.icon
                className="size-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <span className="min-w-0 truncate whitespace-nowrap">
                {item.title}
              </span>
              <NavigationLinkFeedback />
            </Link>
          )
        })}

        <Link
          href="/tools"
          prefetch={false}
          onNavigate={onNavigate}
          aria-current={
            pathname === "/tools"
              ? "page"
              : pathname.startsWith("/tools/")
                ? "location"
                : undefined
          }
          className={cn(
            tileBase,
            (pathname === "/tools" || pathname.startsWith("/tools/")) &&
              "border-foreground/20 bg-accent font-semibold text-accent-foreground"
          )}
        >
          <WrenchIcon
            className="size-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <span className="min-w-0 truncate whitespace-nowrap">
            Learning features
          </span>
          <NavigationLinkFeedback />
        </Link>
      </div>
    </nav>
  )
}

function AssessmentLibraryWithTab(props: QuickToolsGridProps) {
  const tab = useSearchParams().get("tab")
  return <QuickToolsGrid {...props} tab={tab} />
}

export function MobileNavSheetContent({
  user,
  memberships,
  currentSlug,
  pathname,
  hasMockTests,
  onClose,
}: {
  user?: NavbarUser
  memberships?: AppShellData
  currentSlug?: string
  pathname: string
  hasMockTests: boolean
  onClose: () => void
}) {
  const { resolvedTheme, setTheme } = useTheme()
  const { openSettings } = useSettings()
  const [isSigningOut, startSignOut] = React.useTransition()

  const quickToolsProps: QuickToolsGridProps = {
    slug: currentSlug,
    pathname,
    hasMockTests,
    onNavigate: onClose,
  }

  return (
    <SheetContent
      side="bottom"
      className="mobile-nav-glass mx-auto max-w-md overflow-x-hidden overflow-y-auto overscroll-contain rounded-3xl p-4 [--overlay-panel-max-height:min(80dvh,42rem)] [--sheet-bottom-gap:calc(0.625rem+env(safe-area-inset-bottom))] [--sheet-inline-gap:0.75rem] motion-safe:data-ending-style:translate-y-2 motion-safe:data-starting-style:translate-y-2 motion-reduce:transition-none [&_[data-slot=sheet-close]]:size-11"
    >
      <div
        aria-hidden="true"
        className="mx-auto mb-3 h-1 w-10 rounded-full bg-border"
      />

      <SheetHeader className="p-0 pr-12 pb-3 text-left">
        <div className="flex min-w-0 items-center gap-3">
          {user ? (
            <Avatar size="default">
              {user.avatarUrl ? (
                <AvatarImage src={user.avatarUrl} alt="" />
              ) : null}
              <AvatarFallback>{user.initials || "CA"}</AvatarFallback>
            </Avatar>
          ) : null}
          <div className="min-w-0 flex-1">
            <SheetTitle className="truncate text-base font-semibold">
              {user?.name || "Character Arc"}
            </SheetTitle>
            <SheetDescription className="truncate text-xs">
              {user?.email || "Signed in"}
            </SheetDescription>
          </div>
        </div>
      </SheetHeader>

      {memberships && memberships.length > 0 ? (
        <div className="space-y-2.5 border-t border-border/40 py-3">
          <p className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
            Workspaces
          </p>
          <div className="space-y-2">
            {memberships.map((ws) => {
              const isCurrent = ws.slug === currentSlug
              const secondaryTools = ws.installations.filter(
                ({ toolDefinition }) =>
                  !isCurrent ||
                  (toolDefinition.key !== "core.exam-prep" &&
                    toolDefinition.key !== "core.mock-tests")
              )

              return (
                <div
                  key={ws.id}
                  className={cn(
                    "rounded-2xl border bg-background/50 p-2.5",
                    isCurrent ? "border-brand-neon-line/60" : "border-border/50"
                  )}
                >
                  <Link
                    href={workspaceRoutes.home(ws.slug)}
                    prefetch={false}
                    onNavigate={onClose}
                    aria-current={
                      pathname === workspaceRoutes.home(ws.slug)
                        ? "page"
                        : undefined
                    }
                    className="relative flex min-h-11 min-w-0 items-center justify-between gap-2 overflow-hidden rounded-xl px-1.5 font-medium text-foreground outline-none hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      {ws.kind === "PERSONAL" ? (
                        <UserIcon
                          className="size-4 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                      ) : (
                        <BuildingIcon
                          className="size-4 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                      )}
                      <span className="truncate text-sm font-medium">
                        {ws.name}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {isCurrent ? (
                        <span className="rounded-full bg-brand-neon-soft px-2 py-0.5 text-[10px] font-semibold text-brand-neon-ink">
                          Active
                        </span>
                      ) : null}
                      <ChevronRightIcon
                        className="size-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    </div>
                    <NavigationLinkFeedback />
                  </Link>

                  {secondaryTools.length > 0 ? (
                    <div className="mt-2 space-y-1 border-t border-border/30 pt-2">
                      {secondaryTools.map(
                        (installation: AppShellInstallation) => {
                          const toolHome = workspaceRoutes.toolHome(
                            ws.slug,
                            installation.toolDefinition.key
                          )
                          const Icon =
                            mapToolIcon(installation.toolDefinition.icon) ||
                            WrenchIcon

                          return (
                            <Link
                              key={installation.id}
                              href={toolHome || "/tools"}
                              prefetch={false}
                              onNavigate={onClose}
                              aria-current={
                                toolHome && pathname === toolHome
                                  ? "page"
                                  : toolHome &&
                                      pathname.startsWith(`${toolHome}/`)
                                    ? "location"
                                    : undefined
                              }
                              className="relative flex min-h-11 min-w-0 items-center gap-2.5 overflow-hidden rounded-lg px-2 py-1.5 text-sm text-muted-foreground transition-colors outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
                            >
                              <Icon
                                className="size-3.5 shrink-0"
                                aria-hidden="true"
                              />
                              <span className="min-w-0 truncate">
                                {installation.toolDefinition.name}
                              </span>
                              <NavigationLinkFeedback />
                            </Link>
                          )
                        }
                      )}
                    </div>
                  ) : null}
                </div>
              )
            })}
          </div>
        </div>
      ) : null}

      {hasMockTests ? (
        <React.Suspense fallback={<QuickToolsGrid {...quickToolsProps} />}>
          <AssessmentLibraryWithTab {...quickToolsProps} />
        </React.Suspense>
      ) : (
        <QuickToolsGrid {...quickToolsProps} />
      )}

      <div className="space-y-2 border-t border-border/40 pt-3">
        <div
          role="group"
          aria-label="Color theme"
          className="flex items-center gap-1 rounded-xl border border-border/60 bg-muted/40 p-1"
        >
          <button
            type="button"
            aria-pressed={resolvedTheme === "light"}
            onClick={() => setTheme("light")}
            className={cn(
              "flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
              resolvedTheme === "light"
                ? "bg-background font-semibold text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <SunIcon className="size-4 shrink-0" aria-hidden="true" />
            <span>Light</span>
          </button>
          <button
            type="button"
            aria-pressed={resolvedTheme === "dark"}
            onClick={() => setTheme("dark")}
            className={cn(
              "flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
              resolvedTheme === "dark"
                ? "bg-background font-semibold text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <MoonIcon className="size-4 shrink-0" aria-hidden="true" />
            <span>Dark</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          {currentSlug ? (
            <button
              type="button"
              onClick={() => {
                onClose()
                openSettings(undefined, currentSlug)
              }}
              className="flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border border-border/60 bg-background/50 px-3 text-sm font-medium text-foreground transition-colors outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
            >
              <SettingsIcon
                className="size-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <span>Settings</span>
            </button>
          ) : null}

          <button
            type="button"
            disabled={isSigningOut}
            onClick={() =>
              startSignOut(async () => {
                await signOut()
              })
            }
            className="flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border border-destructive/25 bg-destructive/5 px-3 text-sm font-medium text-destructive transition-colors outline-none hover:bg-destructive/10 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 motion-reduce:transition-none"
          >
            {isSigningOut ? (
              <Spinner className="size-4 shrink-0" />
            ) : (
              <LogOutIcon className="size-4 shrink-0" aria-hidden="true" />
            )}
            <span>{isSigningOut ? "Signing out..." : "Sign out"}</span>
          </button>
        </div>
      </div>
    </SheetContent>
  )
}
