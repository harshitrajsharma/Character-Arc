import { Navbar, NavbarDayBackdrop } from "@/components/navigation/navbar"
import { MobileBottomBar } from "@/components/navigation/mobile-bottom-bar"
import { SettingsProvider } from "@/components/settings/settings-provider"
import { BreadcrumbProvider } from "@/components/navigation/breadcrumb-context"
import { requireVerifiedClaims } from "@/lib/auth/session"
import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar"
import { AppSidebar } from "@/components/sidebar/app-sidebar"
import { getAppShellData } from "@/lib/workspaces/workspace-access"
import { cookies } from "next/headers"

function claimString(value: unknown) {
  return typeof value === "string" ? value : undefined
}

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const [claims, memberships, cookieStore] = await Promise.all([
    requireVerifiedClaims(),
    getAppShellData(),
    cookies(),
  ])
  const metadata =
    claims.user_metadata && typeof claims.user_metadata === "object"
      ? claims.user_metadata
      : {}
  const email = claimString(claims.email) ?? "Account"
  const name = claimString(metadata.full_name) ?? email
  const avatarUrl = claimString(metadata.avatar_url)
  const initials = name
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase()

  const userInfo = { name, email, avatarUrl, initials }

  return (
    <SettingsProvider initialUser={userInfo} initialWorkspaces={memberships}>
      <BreadcrumbProvider
        key={claims.sub}
        workspaceSlugs={memberships.map(({ slug }) => slug)}
      >
        <SidebarProvider
          defaultOpen={cookieStore.get("sidebar_state")?.value === "true"}
        >
          <NavbarDayBackdrop />
          <Navbar user={userInfo} memberships={memberships} />
          <AppSidebar
            memberships={memberships}
            collapsible="icon"
            variant="sidebar"
            className="top-0! h-svh!"
          />
          <SidebarInset className="bg-transparent pb-[calc(var(--mobile-nav-clearance)+0.75rem)] md:pb-0">
            {children}
          </SidebarInset>
          <MobileBottomBar user={userInfo} memberships={memberships} />
        </SidebarProvider>
      </BreadcrumbProvider>
    </SettingsProvider>
  )
}
