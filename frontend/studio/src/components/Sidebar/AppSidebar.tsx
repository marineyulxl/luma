import {
  Copy,
  Import,
  Network,
  PanelLeft,
  Search,
  Settings,
  SquarePen,
  Trash2,
  Users,
} from "lucide-react"
import { useTranslation } from "react-i18next"
import { Appearance } from "@/components/Common/Appearance"
import { Button } from "@/components/ui/button"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar"
import useAuth from "@/hooks/useAuth"
import { DirectoryTree } from "./DirectoryTree"
import { LanguageSwitch } from "./LanguageSwitch"
import { Main } from "./Main"
import { User } from "./User"

export function AppSidebar() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const { isMobile, open, toggleSidebar } = useSidebar()
  const collapsed = !isMobile && !open
  const toggleLabel = t(collapsed ? "nav.expandSidebar" : "nav.collapseSidebar")
  const logo = (
    <img
      src="/assets/images/luma-logo.png"
      alt=""
      width={30}
      height={30}
      className="size-[30px] shrink-0 rounded-lg"
    />
  )

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="flex-row items-center gap-3 px-4 py-5 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
        {!collapsed && (
          <>
            {logo}
            <strong className="min-w-0 flex-1 truncate text-base text-sidebar-accent-foreground">
              {t("brand.name")}
            </strong>
          </>
        )}
        {!isMobile && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="group/sidebar-toggle relative size-8 shrink-0"
            aria-label={toggleLabel}
            aria-expanded={open}
            title={toggleLabel}
            onClick={toggleSidebar}
          >
            {collapsed && (
              <span className="group-hover/sidebar-toggle:invisible group-focus-visible/sidebar-toggle:invisible">
                {logo}
              </span>
            )}
            <PanelLeft
              aria-hidden
              className={
                collapsed
                  ? "invisible absolute group-hover/sidebar-toggle:visible group-focus-visible/sidebar-toggle:visible"
                  : undefined
              }
            />
          </Button>
        )}
      </SidebarHeader>
      <div className="px-3 pb-2 group-data-[collapsible=icon]:px-2">
        <SidebarMenuButton
          disabled
          tooltip={t("search.unavailable")}
          aria-label={t("search.label")}
          title={t("search.unavailable")}
          className="gap-2 border border-sidebar-border text-muted-foreground"
        >
          <Search />
          <span>{t("search.label")}</span>
        </SidebarMenuButton>
      </div>
      <SidebarContent>
        <Main
          items={[
            { icon: SquarePen, title: t("nav.newNote"), path: "/" },
            { icon: Copy, title: t("nav.records"), path: "/records" },
            { icon: Network, title: t("nav.threads"), path: "/threads" },
          ]}
        />
        {user && <DirectoryTree key={user.id} ownerId={user.id} />}
      </SidebarContent>
      <SidebarFooter className="border-t group-data-[collapsible=icon]:[&_[data-sidebar=group]]:p-0">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              disabled
              className="h-9 gap-3 disabled:opacity-75"
            >
              <Import />
              <span>{t("nav.import")}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton
              disabled
              className="h-9 gap-3 disabled:opacity-75"
            >
              <Trash2 />
              <span>{t("nav.trash")}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        <Main
          items={[
            { icon: Settings, title: t("nav.settings"), path: "/settings" },
            ...(user?.is_superuser
              ? [
                  {
                    icon: Users,
                    title: t("nav.accounts"),
                    path: "/admin" as const,
                  },
                ]
              : []),
          ]}
        />
        <User user={user} />
        <div className="flex items-center justify-between gap-2 border-t px-2 pt-3 group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:px-0">
          <LanguageSwitch />
          <Appearance />
        </div>
      </SidebarFooter>
    </Sidebar>
  )
}

export default AppSidebar
