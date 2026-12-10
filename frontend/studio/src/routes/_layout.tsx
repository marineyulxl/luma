import {
  createFileRoute,
  Outlet,
  redirect,
  useRouterState,
} from "@tanstack/react-router"
import { useMemo, useState } from "react"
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
import { cn } from "@/lib/utils"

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
  const [leading, setLeading] = useState<HTMLDivElement | null>(null)
  const [trailing, setTrailing] = useState<HTMLDivElement | null>(null)
  const editorHeader = useMemo(
    () => ({ leading, trailing }),
    [leading, trailing],
  )
  const { t } = useTranslation()
  const path = useRouterState({ select: (state) => state.location.pathname })
  const isEditor = path === "/"
  return (
    <EditorHeaderContext value={editorHeader}>
      <SidebarProvider>
        <AppSidebar />
        <SidebarInset className="min-w-0">
          <header
            className={cn(
              "sticky top-0 z-10 flex min-h-14 shrink-0 items-center gap-3 bg-background px-4 md:px-6",
              !isEditor && path !== "/records" && "border-b",
            )}
          >
            <SidebarTrigger
              className="md:hidden"
              aria-label={t("nav.toggle")}
            />
            {isEditor ? (
              <>
                <div ref={setLeading} className="min-w-0 flex-1" />
                <div ref={setTrailing} className="min-w-0 max-w-[60%]" />
              </>
            ) : (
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
            )}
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
