"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname, useSearchParams } from "next/navigation"
import { useTheme } from "next-themes"
import {
  WrenchIcon,
  MoreHorizontalIcon,
  SettingsIcon,
  SunIcon,
  MoonIcon,
  LogOutIcon,
  UserIcon,
  BuildingIcon,
  ChevronRightIcon,
} from "lucide-react"

import { cn } from "@/lib/utils"
import { useSettings } from "@/components/settings/settings-provider"
import {
  getAssessmentDestination,
  getAssessmentLibraryLinks,
} from "@/components/sidebar/assessment-navigation"
import { mapToolIcon } from "@/lib/tools/presentation"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import type { getAppShellData } from "@/lib/workspaces/workspace-access"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { signOut } from "@/lib/auth/actions"
import { Spinner } from "@/components/ui/spinner"
import { NavigationLinkFeedback } from "./navigation-link-feedback"
import {
  type NavbarUser,
  getLearningDestinations,
  isNavbarDestinationActive,
  resolveNavigationWorkspace,
} from "./navbar-data"

type AppShellData = NonNullable<Awaited<ReturnType<typeof getAppShellData>>>
type AppShellInstallation = AppShellData[number]["installations"][number]

type MobileBottomBarProps = {
  user?: NavbarUser
  memberships?: AppShellData
}

const dockItem =
  "relative flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-full px-1 text-[11px] leading-tight font-medium outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-safe:transition-[background-color,color,scale] motion-safe:active:scale-[0.97]"
const dockItemSelected =
  "bg-foreground/10 font-semibold text-foreground shadow-xs inset-shadow-[0_1px_0_0_var(--background)]"

function AssessmentLibraryLinks({
  slug,
  pathname,
  tab = null,
  onNavigate,
}: {
  slug: string
  pathname: string
  tab?: string | null
  onNavigate: () => void
}) {
  const home = workspaceRoutes.mockTests.home(slug)
  const current = getAssessmentDestination(pathname, home, tab)
  return (
    <nav
      aria-label="Assessment library"
      className="space-y-1 border-t border-border/40 py-3"
    >
      <p className="px-3 pb-1 text-xs font-semibold text-muted-foreground">
        Assessment library
      </p>
      {getAssessmentLibraryLinks(slug).map((item) => (
        <Link
          key={item.key}
          href={item.url}
          onNavigate={onNavigate}
          aria-current={
            current === item.key
              ? pathname === home || pathname === item.url
                ? "page"
                : "location"
              : undefined
          }
          className={cn(
            "flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
            current === item.key &&
              "bg-accent font-semibold text-accent-foreground"
          )}
        >
          <item.icon
            className="size-4 text-muted-foreground"
            aria-hidden="true"
          />
          {item.title}
        </Link>
      ))}
    </nav>
  )
}

function AssessmentLibraryWithTab(
  props: React.ComponentProps<typeof AssessmentLibraryLinks>
) {
  const tab = useSearchParams().get("tab")
  return <AssessmentLibraryLinks {...props} tab={tab} />
}

export function MobileBottomBar({ user, memberships }: MobileBottomBarProps) {
  const pathname = usePathname()
  const { resolvedTheme, setTheme } = useTheme()
  const { openSettings } = useSettings()
  const [drawerOpen, setDrawerOpen] = React.useState(false)
  const [isSigningOut, startSignOut] = React.useTransition()
  const isDark = resolvedTheme === "dark"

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
  const assessmentLibraryProps =
    currentSlug && installedKeys.includes("core.mock-tests")
      ? { slug: currentSlug, pathname, onNavigate: () => setDrawerOpen(false) }
      : null

  return (
    <nav
      aria-label="Mobile Navigation"
      className="mobile-nav-glass fixed right-[max(0.75rem,env(safe-area-inset-right))] bottom-[calc(0.625rem+env(safe-area-inset-bottom))] left-[max(0.75rem,env(safe-area-inset-left))] z-40 mx-auto flex h-14 max-w-md items-center gap-1 rounded-full p-1 md:hidden"
    >
      {destinations.map((item) => {
        const Icon = item.icon,
          active = isNavbarDestinationActive(pathname, item)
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
              dockItem,
              active ? dockItemSelected : "text-muted-foreground"
            )}
          >
            <Icon className="size-4.5" aria-hidden="true" />
            <span>{item.label}</span>
            <NavigationLinkFeedback />
          </Link>
        )
      })}

      <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
        <SheetTrigger
          aria-label="Open more menu"
          className={cn(
            dockItem,
            drawerOpen ? dockItemSelected : "text-muted-foreground"
          )}
        >
          <MoreHorizontalIcon className="size-4.5" aria-hidden="true" />
          <span>More</span>
        </SheetTrigger>

        <SheetContent
          side="bottom"
          className="mobile-nav-glass mx-auto max-w-md overflow-y-auto overscroll-contain rounded-3xl p-4 [--overlay-panel-max-height:min(80dvh,42rem)] [--sheet-bottom-gap:calc(0.625rem+env(safe-area-inset-bottom))] [--sheet-inline-gap:0.75rem] motion-safe:data-ending-style:translate-y-2 motion-safe:data-starting-style:translate-y-2 motion-reduce:transition-none [&_[data-slot=sheet-close]]:size-11"
        >
          <SheetHeader className="p-0 pr-12 pb-4 text-left">
            <div className="flex items-center gap-3">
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

          {/* Workspaces & Installed Tools */}
          {memberships && memberships.length > 0 ? (
            <div className="space-y-4 py-3">
              <p className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                Workspaces & learning
              </p>
              <div className="space-y-2">
                {memberships.map((ws) => (
                  <div
                    key={ws.id}
                    className="rounded-2xl border border-border/50 bg-background/50 p-3"
                  >
                    <Link
                      href={workspaceRoutes.home(ws.slug)}
                      prefetch={false}
                      onNavigate={() => setDrawerOpen(false)}
                      aria-current={
                        pathname === workspaceRoutes.home(ws.slug)
                          ? "page"
                          : undefined
                      }
                      className="flex min-h-11 min-w-0 items-center justify-between gap-2 rounded-lg font-medium text-foreground outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        {ws.kind === "PERSONAL" ? (
                          <UserIcon className="size-4 text-muted-foreground" />
                        ) : (
                          <BuildingIcon className="size-4 text-muted-foreground" />
                        )}
                        <span className="truncate text-sm font-medium">
                          {ws.name}
                        </span>
                      </div>
                      <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />
                    </Link>

                    {ws.installations.length > 0 ? (
                      <div className="mt-2.5 space-y-1 border-t border-border/30 pt-2.5 empty:hidden">
                        {ws.installations
                          .filter(
                            ({ toolDefinition }) =>
                              ws.slug !== currentSlug ||
                              (toolDefinition.key !== "core.exam-prep" &&
                                toolDefinition.key !== "core.mock-tests")
                          )
                          .map((installation: AppShellInstallation) => {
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
                                onNavigate={() => setDrawerOpen(false)}
                                aria-current={
                                  toolHome && pathname === toolHome
                                    ? "page"
                                    : toolHome &&
                                        pathname.startsWith(`${toolHome}/`)
                                      ? "location"
                                      : undefined
                                }
                                className="flex min-h-11 items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm text-muted-foreground transition-colors outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                <Icon className="size-3.5" />
                                <span>{installation.toolDefinition.name}</span>
                              </Link>
                            )
                          })}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {assessmentLibraryProps ? (
            <React.Suspense
              fallback={<AssessmentLibraryLinks {...assessmentLibraryProps} />}
            >
              <AssessmentLibraryWithTab {...assessmentLibraryProps} />
            </React.Suspense>
          ) : null}

          {/* Quick Actions & Settings */}
          <div className="space-y-1 border-t border-border/40 py-3">
            <Link
              href="/tools"
              prefetch={false}
              onNavigate={() => setDrawerOpen(false)}
              className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
            >
              <WrenchIcon
                className="size-4 text-muted-foreground"
                aria-hidden="true"
              />
              Learning features
            </Link>
            {/* Workspace Tab */}
            {currentSlug ? (
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false)
                  openSettings("workspace", currentSlug)
                }}
                className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-foreground transition-colors hover:bg-accent"
              >
                <SettingsIcon className="size-4 text-muted-foreground" />
                <span>Settings</span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => setTheme(isDark ? "light" : "dark")}
              className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-foreground transition-colors hover:bg-accent"
            >
              {isDark ? (
                <SunIcon className="size-4 text-muted-foreground" />
              ) : (
                <MoonIcon className="size-4 text-muted-foreground" />
              )}
              <span>
                {isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
              </span>
            </button>

            <button
              type="button"
              disabled={isSigningOut}
              onClick={() =>
                startSignOut(async () => {
                  await signOut()
                })
              }
              className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-destructive transition-colors hover:bg-destructive/10"
            >
              {isSigningOut ? (
                <Spinner className="size-4" />
              ) : (
                <LogOutIcon className="size-4" />
              )}
              <span>{isSigningOut ? "Signing out..." : "Sign out"}</span>
            </button>
          </div>
        </SheetContent>
      </Sheet>
    </nav>
  )
}
