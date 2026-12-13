"use client"

import { BreadcrumbLink } from "@/components/navigation/breadcrumb-link"

import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar"

export type SidebarDestination = {
  title: string
  url: string
  icon: React.ReactNode
  current?: "page" | "location"
  prefetch?: boolean
  breadcrumbLabel?: string
}

export function NavMain({ items }: { items: SidebarDestination[] }) {
  const { dismissSidebarOverlay } = useSidebar()

  return (
    <SidebarMenu>
      {items.map((item) => (
        <SidebarMenuItem key={item.url}>
          <SidebarMenuButton
            isActive={Boolean(item.current)}
            tooltip={item.title}
            className="motion-safe:transition-colors max-md:min-h-11 md:h-9 data-active:bg-sidebar-accent data-active:font-semibold"
            render={
              <BreadcrumbLink
                href={item.url}
                breadcrumb={
                  item.breadcrumbLabel
                    ? { label: item.breadcrumbLabel }
                    : undefined
                }
                prefetch={item.prefetch}
                aria-label={item.title}
                aria-current={item.current}
                onNavigate={dismissSidebarOverlay}
              />
            }
          >
            {item.icon}
            <span>{item.title}</span>
          </SidebarMenuButton>
        </SidebarMenuItem>
      ))}
    </SidebarMenu>
  )
}
