"use client"

import { Suspense, useId, type ComponentProps } from "react"
import Link from "next/link"
import { usePathname, useSearchParams } from "next/navigation"
import { BookOpenIcon, SettingsIcon, WrenchIcon } from "lucide-react"
import { CharacterArcMark } from "@/components/brand/character-arc-logo"
import type { getAppShellData } from "@/lib/workspaces/workspace-access"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import { isNativeLearningModule } from "@/lib/workspaces/native-modules"
import { mapToolIcon } from "@/lib/tools/presentation"
import {
  getLearningDestinations,
  isNavbarDestinationActive,
  resolveNavigationWorkspace,
} from "@/components/navigation/navbar-data"
import {
  getAssessmentDestination,
  getAssessmentLibraryLinks,
} from "@/components/sidebar/assessment-navigation"
import { NavMain, type SidebarDestination } from "@/components/sidebar/nav-main"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar"
import { useSettings } from "@/components/settings/settings-provider"

type AppShellData = NonNullable<Awaited<ReturnType<typeof getAppShellData>>>
type Workspace = AppShellData[number]

function currentLocation(pathname: string, href: string) {
  if (pathname === href) return "page"
  if (pathname.startsWith(`${href}/`)) return "location"
}

function SidebarSection({
  label,
  items,
}: {
  label: string
  items: SidebarDestination[]
}) {
  if (!items.length) return null

  return (
    <SidebarGroup className="py-1">
      <SidebarGroupLabel>{label}</SidebarGroupLabel>
      <SidebarGroupContent>
        <NavMain items={items} />
      </SidebarGroupContent>
    </SidebarGroup>
  )
}

function SidebarDestinations({
  pathname,
  workspace,
  assessmentTab = null,
}: {
  pathname: string
  workspace?: Workspace
  assessmentTab?: string | null
}) {
  const slug = workspace?.slug
  const keys =
    workspace?.installations.map((item) => item.toolDefinition.key) ?? []
  const assessmentPath = slug ? workspaceRoutes.mockTests.home(slug) : undefined
  const currentAssessment = assessmentPath
    ? getAssessmentDestination(pathname, assessmentPath, assessmentTab)
    : null
  const exams: SidebarDestination[] =
    workspace && keys.includes("core.exam-prep")
      ? workspace.exams.map((exam) => {
          const url = workspaceRoutes.examPrep.exam(workspace.slug, exam.id)
          return {
            title: exam.title,
            url,
            breadcrumbLabel: exam.title,
            icon: <BookOpenIcon aria-hidden="true" />,
            current: currentLocation(pathname, url),
          }
        })
      : []
  const primary = getLearningDestinations(slug, keys).map<SidebarDestination>(
    (item) => ({
      title: item.label,
      url: item.href,
      icon: <item.icon aria-hidden="true" />,
      current:
        isNavbarDestinationActive(pathname, item) &&
        (item.key !== "assessments" || currentAssessment === "assessments") &&
        (item.key !== "exam-prep" || !exams.some((exam) => exam.current))
          ? (currentLocation(pathname, item.href) ?? "location")
          : undefined,
    })
  )
  const library: SidebarDestination[] =
    slug && assessmentPath && keys.includes("core.mock-tests")
      ? getAssessmentLibraryLinks(slug).map((item) => ({
          title: item.title,
          url: item.url,
          icon: <item.icon aria-hidden="true" />,
          current:
            currentAssessment === item.key
              ? (currentLocation(pathname, item.url) ??
                (pathname === assessmentPath ? "page" : "location"))
              : undefined,
        }))
      : []
  const otherTools =
    workspace?.installations.flatMap<SidebarDestination>((installation) => {
      const definition = installation.toolDefinition
      if (isNativeLearningModule(definition.key)) return []
      const url = workspaceRoutes.toolHome(workspace.slug, definition.key)
      if (!url) return []
      const Icon = mapToolIcon(definition.icon) || WrenchIcon
      return [
        {
          title: definition.name,
          url,
          icon: <Icon aria-hidden="true" />,
          current: currentLocation(pathname, url),
          prefetch: false,
        },
      ]
    }) ?? []

  return (
    <>
      <SidebarSection label="Workspace" items={primary} />
      <SidebarSection label="Active exams" items={exams} />
      <SidebarSection label="Assessment library" items={library} />
      <SidebarSection label="Optional modules" items={otherTools} />
    </>
  )
}

function AssessmentSidebarDestinations(
  props: ComponentProps<typeof SidebarDestinations>
) {
  const tab = useSearchParams().get("tab")
  return <SidebarDestinations {...props} assessmentTab={tab} />
}

export function AppSidebar({
  memberships,
  ...props
}: ComponentProps<typeof Sidebar> & { memberships: AppShellData }) {
  const pathname = usePathname()
  const navigationId = useId()
  const { openSettings } = useSettings()
  const { isMobile, open, openMobile, dismissSidebarOverlay } = useSidebar()
  const workspace = resolveNavigationWorkspace(pathname, memberships)
  const homeHref = workspace
    ? `/workspace/${encodeURIComponent(workspace.slug)}`
    : "/workspace"
  const destinations = (
    <SidebarDestinations pathname={pathname} workspace={workspace} />
  )
  const usesAssessmentTab =
    workspace && pathname === workspaceRoutes.mockTests.home(workspace.slug)

  return (
    <Sidebar {...props}>
      <SidebarHeader className="flex h-15 shrink-0 flex-row items-center justify-between gap-2 px-4 py-0 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
        <Link
          href={homeHref}
          aria-label={workspace?.name ?? "Character Arc workspace"}
          className="inline-flex min-w-0 items-center gap-2.5 rounded-md outline-none focus-visible:ring-3 focus-visible:ring-brand-neon-line"
        >
          <CharacterArcMark className="size-7 shrink-0" />
          <span
            className="min-w-0 truncate text-sm font-semibold group-data-[collapsible=icon]:hidden"
            title={workspace?.name}
          >
            {workspace?.name ?? "Character Arc"}
          </span>
        </Link>
        <SidebarTrigger
          aria-controls={navigationId}
          aria-expanded={isMobile ? openMobile : open}
          className="shrink-0 group-data-[collapsible=icon]:hidden"
        />
      </SidebarHeader>
      <SidebarContent className="gap-1 group-data-[collapsible=icon]:overflow-y-auto">
        <nav id={navigationId} aria-label="Workspace navigation">
          {usesAssessmentTab ? (
            <Suspense fallback={destinations}>
              <AssessmentSidebarDestinations
                pathname={pathname}
                workspace={workspace}
              />
            </Suspense>
          ) : (
            destinations
          )}
        </nav>
      </SidebarContent>
      <SidebarFooter className="gap-1">
        {workspace ? (
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                aria-label="Workspace settings"
                tooltip="Workspace settings"
                className="max-md:min-h-11"
                onClick={() => {
                  dismissSidebarOverlay()
                  openSettings(undefined, workspace.slug)
                }}
              >
                <SettingsIcon aria-hidden="true" />
                <span>Workspace settings</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        ) : null}
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
