"use client"

import Link from "next/link"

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
}

export function NavMain({ items }: { items: SidebarDestination[] }) {
  const { setOpenMobile } = useSidebar()

  return (
    <SidebarMenu>
      {items.map((item) => (
        <SidebarMenuItem key={item.url}>
          <SidebarMenuButton
            isActive={Boolean(item.current)}
            tooltip={item.title}
            className="motion-safe:transition-colors max-md:min-h-11 md:h-9 data-active:bg-sidebar-accent data-active:font-semibold"
            render={
              <Link
                href={item.url}
                prefetch={item.prefetch}
                aria-label={item.title}
                aria-current={item.current}
                onNavigate={() => setOpenMobile(false)}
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
