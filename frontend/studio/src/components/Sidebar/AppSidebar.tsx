import {
  Files,
  MessageSquarePlus,
  Network,
  PanelLeft,
  Search,
  SquarePen,
} from "lucide-react"
import { lazy, Suspense, useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { Appearance, useStudioStyle } from "@/components/Common/Appearance"
import { SettingsWindow } from "@/components/UserSettings/SettingsWindow"
import { Button } from "@/components/ui/button"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenuButton,
  useSidebar,
} from "@/components/ui/sidebar"
import useAuth from "@/hooks/useAuth"
import { ChatNavigation, WorkspaceSwitch } from "./ChatNavigation"
import { DirectoryTree } from "./DirectoryTree"
import { LanguageSwitch } from "./LanguageSwitch"
import { type Item, Main } from "./Main"
import { User } from "./User"

const MarkdownImportDialog = lazy(
  () => import("@/components/MarkdownImportDialog"),
)

export function AppSidebar({
  onSearch,
  chat,
}: {
  onSearch: () => void
  chat: boolean
}) {
  const { t } = useTranslation()
  const { user } = useAuth()
  const { isMobile, open, toggleSidebar, setOpenMobile } = useSidebar()
  const preference = useStudioStyle(user?.id)
  const [importing, setImporting] = useState(false)
  const [settings, setSettings] = useState(false)
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (
        e.key !== "," ||
        !(e.metaKey || e.ctrlKey) ||
        e.isComposing ||
        e.defaultPrevented ||
        document.querySelector('[role="dialog"]')
      )
        return
      e.preventDefault()
      setSettings(true)
    }
    window.addEventListener("keydown", shortcut)
    return () => window.removeEventListener("keydown", shortcut)
  }, [])
  const canChat = import.meta.env.DEV && !!user?.is_superuser
  const items: Item[] = []
  if (!chat) items.push({ icon: SquarePen, title: t("nav.newNote"), path: "/" })
  if (canChat)
    items.push({
      icon: MessageSquarePlus,
      title: t("nav.newChat"),
      path: "/chat",
    })
  if (!chat)
    items.push(
      { icon: Files, title: t("nav.records"), path: "/records" },
      { icon: Network, title: t("nav.threads"), path: "/threads" },
    )
  const collapsed = !isMobile && !open
  const toggleLabel = t(collapsed ? "nav.expandSidebar" : "nav.collapseSidebar")
  const logo = (
    <img
      src="/assets/images/luma-logo.png"
      alt=""
      width={30}
      height={30}
      className="size-[30px] shrink-0 rounded-[9px] shadow-sm"
    />
  )

  return (
    <>
      <Sidebar collapsible="icon">
        <SidebarHeader className="flex-row items-center gap-2.5 px-4 pt-[max(1.5rem,env(safe-area-inset-top))] pb-5 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
          {!collapsed && (
            <>
              {logo}
              <strong className="min-w-0 flex-1 truncate text-[17px] tracking-tight text-sidebar-accent-foreground">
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
        <div className="px-3 pb-1">
          <SidebarMenuButton
            onClick={() => {
              if (isMobile) setOpenMobile(false)
              onSearch()
            }}
            tooltip={t("search.label")}
            aria-label={t("search.label")}
            title={t("workspace.resultSearch")}
            className="sidebar-search h-10 gap-2 md:h-9"
          >
            <Search />
            {!collapsed && (
              <>
                <span>{t("search.label")}</span>
                {!isMobile && (
                  <kbd aria-hidden className="ms-auto text-[11px]">
                    {/Mac|iPhone|iPad/.test(navigator.platform)
                      ? "⌘ K"
                      : "Ctrl K"}
                  </kbd>
                )}
              </>
            )}
          </SidebarMenuButton>
        </div>
        {canChat && <WorkspaceSwitch chat={chat} />}
        <SidebarContent>
          <Main items={items} />
          {chat && canChat ? (
            <ChatNavigation />
          ) : (
            user && <DirectoryTree key={user.id} ownerId={user.id} />
          )}
        </SidebarContent>
        <SidebarFooter className="gap-1.5 px-3 pb-3">
          <div className="flex items-center gap-1 border-y py-2 group-data-[collapsible=icon]:flex-col [&>ul]:min-w-0 [&>ul]:flex-1">
            <User
              openImport={() => setImporting(true)}
              user={user}
              openSettings={() => setSettings(true)}
            />
          </div>
          <div className="flex items-center justify-between gap-2 px-0 pt-1 group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:px-0">
            <LanguageSwitch />
            <Appearance />
          </div>
        </SidebarFooter>
      </Sidebar>
      {importing && (
        <Suspense fallback={null}>
          <MarkdownImportDialog close={() => setImporting(false)} />
        </Suspense>
      )}
      {settings && (
        <SettingsWindow
          preference={preference}
          close={() => setSettings(false)}
        />
      )}
    </>
  )
}

export default AppSidebar
