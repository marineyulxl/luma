import {
  Link as RouterLink,
  useRouterState,
  useSearch,
} from "@tanstack/react-router"
import { ChevronRight, FolderMinus, type LucideIcon } from "lucide-react"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { unassigned } from "@/components/placement/outline"
import { usePlacement } from "@/components/placement/PlacementProvider"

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
  const { t } = useTranslation()
  const { tree, drag, activeId, records } = usePlacement()
  const [filters, setFilters] = useState(true)
  const [draft, setDraft] = useState(() => crypto.randomUUID())
  const { isMobile, setOpenMobile } = useSidebar()
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  })
  const search = useSearch({ strict: false })
  const handleMenuClick = () => {
    if (isMobile) {
      setOpenMobile(false)
    }
  }

  return (
    <SidebarGroup className="px-3">
      <SidebarGroupContent>
        <SidebarMenu>
          {items.map((item) => {
            const isActive =
              item.path === "/records"
                ? records === "all"
                : item.path !== "/chat" &&
                  pathname === item.path &&
                  (item.path !== "/" || (!activeId && !search.folder))

            return (
              <SidebarMenuItem key={item.path}>
                <SidebarMenuButton
                  className="h-11 gap-2.5 md:h-7.5 md:py-1.25"
                  tooltip={item.title}
                  isActive={isActive}
                  asChild
                >
                  <RouterLink
                    to={item.path}
                    viewTransition={
                      item.path === "/chat" &&
                      pathname !== "/chat" &&
                      !isMobile &&
                      !window.matchMedia("(prefers-reduced-motion: reduce)")
                        .matches
                    }
                    aria-label={item.title}
                    state={item.path === "/chat" ? { chatId: draft } : {}}
                    search={item.path === "/" ? { draft } : {}}
                    onClick={() => {
                      if (item.path === "/" || item.path === "/chat")
                        setDraft(crypto.randomUUID())
                      handleMenuClick()
                    }}
                  >
                    <item.icon />
                    <span>{item.title}</span>
                  </RouterLink>
                </SidebarMenuButton>
                {item.path === "/records" && (
                  <>
                    <button
                      type="button"
                      aria-label={t("placement.filter")}
                      aria-expanded={filters}
                      className="absolute top-1 end-1 flex h-9 w-8 items-center justify-center rounded-md hover:bg-accent md:top-0 md:h-7.5 group-data-[collapsible=icon]:hidden"
                      onClick={() => setFilters(!filters)}
                    >
                      <ChevronRight
                        className={filters ? "size-4 rotate-90" : "size-4"}
                      />
                    </button>
                    {(filters || !!drag.ghost) && (
                      <SidebarMenuButton
                        className="mt-1 h-9 ps-7 md:mt-0 md:h-7.5 md:py-1.25 group-data-[collapsible=icon]:hidden"
                        asChild
                        isActive={records === "unassigned"}
                      >
                        <RouterLink
                          to="/records"
                          search={{ unassigned: true }}
                          onClick={handleMenuClick}
                          aria-label={t("placement.loose")}
                          {...drag.dropProps(unassigned)}
                        >
                          <FolderMinus />
                          {t("placement.loose")}
                          <small className="ms-auto me-2 text-muted-foreground">
                            {tree.loose}
                          </small>
                        </RouterLink>
                      </SidebarMenuButton>
                    )}
                  </>
                )}
              </SidebarMenuItem>
            )
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  )
}
