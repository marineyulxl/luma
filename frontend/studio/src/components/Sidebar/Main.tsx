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
  const { pathname, search } = useRouterState({
    select: (state) => state.location,
  })

  const handleMenuClick = () => {
    if (isMobile) {
      setOpenMobile(false)
    }
  }

  return (
    <SidebarGroup className="px-3">
      <SidebarGroupContent>
        <SidebarMenu className="gap-1">
          {items.map((item) => {
            const isActive =
              item.path === "/records"
                ? !search.space &&
                  (pathname === "/records" ||
                    (pathname === "/" && !!search.note))
                : pathname === item.path &&
                  (item.path !== "/" || (!search.note && !search.space))

            return (
              <SidebarMenuItem key={item.path}>
                <SidebarMenuButton
                  className="h-11 gap-2.5 rounded-[9px] md:h-9"
                  tooltip={item.title}
                  isActive={isActive}
                  asChild
                >
                  <RouterLink
                    to={item.path}
                    aria-label={item.title}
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
