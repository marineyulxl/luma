import { Link as RouterLink, useRouterState } from "@tanstack/react-router"
import type { LucideIcon } from "lucide-react"
import { useState } from "react"

import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar"
import type { FileRouteTypes } from "@/routeTree.gen"

export type Item = {
  icon: LucideIcon
  title: string
  path: FileRouteTypes["to"]
}

interface MainProps {
  items: Item[]
}

export function Main({ items }: MainProps) {
  const [draft, setDraft] = useState(() => crypto.randomUUID())
  const { isMobile, setOpenMobile } = useSidebar()
  const currentPath = useRouterState({
    select: (state) => state.location.pathname,
  })

  const handleMenuClick = () => {
    if (isMobile) {
      setOpenMobile(false)
    }
  }

  return (
    <SidebarGroup>
      <SidebarGroupContent>
        <SidebarMenu className="gap-1">
          {items.map((item) => {
            const isActive = currentPath === item.path

            return (
              <SidebarMenuItem key={item.path}>
                <SidebarMenuButton
                  className="h-11 gap-3 rounded-md md:h-9"
                  tooltip={item.title}
                  isActive={isActive}
                  asChild
                >
                  <RouterLink
                    to={item.path}
                    search={item.path === "/" ? { draft } : {}}
                    onClick={() => {
                      if (item.path === "/") setDraft(crypto.randomUUID())
                      handleMenuClick()
                    }}
                  >
                    <item.icon />
                    <span>{item.title}</span>
                  </RouterLink>
                </SidebarMenuButton>
              </SidebarMenuItem>
            )
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  )
}
