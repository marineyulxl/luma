import {
  createFileRoute,
  Outlet,
  redirect,
  useRouterState,
} from "@tanstack/react-router"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { EditorHeaderContext } from "@/components/EditorHeaderSlot"

import AppSidebar from "@/components/Sidebar/AppSidebar"
import { DirectoryBreadcrumbs } from "@/components/Sidebar/DirectoryBreadcrumbs"
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar"
import { isLoggedIn } from "@/hooks/useAuth"

export const Route = createFileRoute("/_layout")({
  component: Layout,
  beforeLoad: () => {
    if (!isLoggedIn()) throw redirect({ to: "/login" })
  },
})

const titles: Record<string, import("i18next").ParseKeys> = {
  "/": "nav.newNote",
  "/records": "nav.records",
  "/settings": "nav.settings",
  "/admin": "nav.accounts",
  "/threads": "nav.threads",
}

function Layout() {
  const [editorHeader, setEditorHeader] = useState<HTMLDivElement | null>(null)
  const { t } = useTranslation()
  const path = useRouterState({ select: (state) => state.location.pathname })
  return (
    <EditorHeaderContext value={editorHeader}>
      <SidebarProvider>
        <AppSidebar />
        <SidebarInset className="min-w-0">
          <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-3 border-b bg-background px-4 md:px-6">
            <SidebarTrigger aria-label={t("nav.toggle")} />
            <DirectoryBreadcrumbs
              fallback={
                <span className="truncate text-sm font-medium">
                  {titles[path]
                    ? t(titles[path])
                    : path === "/items"
                      ? "Items"
                      : "Studio"}
                </span>
              }
            />
            <div
              ref={setEditorHeader}
              className="ms-auto flex shrink-0 items-center gap-2"
            />
          </header>
          <div
            className={
              path === "/records"
                ? "flex flex-1"
                : "mx-auto w-full max-w-7xl p-6 md:p-8"
            }
          >
            <Outlet />
          </div>
        </SidebarInset>
      </SidebarProvider>
    </EditorHeaderContext>
  )
}
