import {
  Copy,
  Diamond,
  Home,
  Import,
  Network,
  Settings,
  Trash2,
  Users,
} from "lucide-react"
import { useTranslation } from "react-i18next"
import { Appearance } from "@/components/Common/Appearance"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar"
import useAuth from "@/hooks/useAuth"
import { Main } from "./Main"
import { User } from "./User"

export function AppSidebar() {
  const { i18n, t } = useTranslation()
  const { user } = useAuth()
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="flex-row items-center gap-3 px-4 py-5 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
        <Diamond
          aria-hidden
          className="size-5 shrink-0 fill-slate-500 text-slate-600"
        />
        <strong className="truncate text-base group-data-[collapsible=icon]:hidden">
          {t("brand.name")}
        </strong>
      </SidebarHeader>
      <SidebarContent>
        <Main
          items={[
            { icon: Home, title: t("nav.home"), path: "/" },
            { icon: Copy, title: t("nav.records"), path: "/records" },
            { icon: Network, title: t("nav.threads"), path: "/threads" },
          ]}
        />
        <SidebarGroup>
          <SidebarGroupLabel>{t("nav.spaces")}</SidebarGroupLabel>
          <span className="px-2 text-xs text-muted-foreground group-data-[collapsible=icon]:hidden">
            {t("spaces.unavailable")}
          </span>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="border-t">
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
              ? [{ icon: Users, title: t("nav.accounts"), path: "/admin" }]
              : []),
          ]}
        />
        <User user={user} />
        <div className="flex items-center justify-between gap-2 border-t px-2 pt-3 group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:px-0">
          <fieldset
            aria-label={t("language.label")}
            className="flex rounded-full border p-0.5 group-data-[collapsible=icon]:flex-col"
          >
            {(["zh-CN", "en"] as const).map((code) => (
              <button
                key={code}
                type="button"
                lang={code}
                aria-pressed={i18n.language === code}
                onClick={() => void i18n.changeLanguage(code)}
                className="min-h-8 rounded-full px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm group-data-[collapsible=icon]:px-1"
              >
                {code === "en" ? "EN" : "中文"}
              </button>
            ))}
          </fieldset>
          <Appearance />
        </div>
      </SidebarFooter>
    </Sidebar>
  )
}

export default AppSidebar
