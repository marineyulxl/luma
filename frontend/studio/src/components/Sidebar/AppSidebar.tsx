import {
  Copy,
  Globe,
  Import,
  Network,
  Settings,
  SquarePen,
  Trash2,
  Users,
} from "lucide-react"
import { useTranslation } from "react-i18next"
import { Appearance } from "@/components/Common/Appearance"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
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
        <img
          src="/assets/images/luma-logo.png"
          alt=""
          width={32}
          height={32}
          className="shrink-0 rounded-lg"
        />
        <strong className="truncate text-base text-sidebar-accent-foreground group-data-[collapsible=icon]:hidden">
          {t("brand.name")}
        </strong>
      </SidebarHeader>
      <SidebarContent>
        <Main
          items={[
            { icon: SquarePen, title: t("nav.newNote"), path: "/" },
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
              ? [{ icon: Users, title: t("nav.accounts"), path: "/admin" }]
              : []),
          ]}
        />
        <User user={user} />
        <div className="flex items-center justify-between gap-2 border-t px-2 pt-3 group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:px-0">
          <fieldset
            aria-label={t("language.label")}
            className="language-switch flex whitespace-nowrap rounded-full border p-0.5 group-data-[collapsible=icon]:hidden"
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
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="hidden size-8 group-data-[collapsible=icon]:inline-flex"
                aria-label={t("language.label")}
                title={t("language.label")}
              >
                <Globe aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="right" align="end">
              <DropdownMenuRadioGroup
                value={i18n.language}
                onValueChange={(code) => void i18n.changeLanguage(code)}
              >
                <DropdownMenuRadioItem value="zh-CN" lang="zh-CN">
                  中文
                </DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="en" lang="en">
                  English
                </DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          <Appearance />
        </div>
      </SidebarFooter>
    </Sidebar>
  )
}

export default AppSidebar
