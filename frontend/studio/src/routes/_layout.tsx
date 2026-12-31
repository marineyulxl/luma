import {
  createFileRoute,
  Link,
  Outlet,
  redirect,
  useNavigate,
  useRouterState,
} from "@tanstack/react-router"
import {
  ChevronLeft,
  Maximize2,
  Minimize2,
  Search,
  SquarePen,
} from "lucide-react"
import { type CSSProperties, useEffect, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { ChatHistoryContext, useChatHistory } from "@/components/chat/history"
import { ExtensionConnection } from "@/components/ExtensionConnection"
import { EditorHeaderContext } from "@/components/editor/EditorHeaderSlot"
import {
  NoteCount,
  NoteList,
  NoteOrderButton,
  NotePlaceholder,
  useNoteSummaries,
} from "@/components/NoteList"
import { NoteSearch } from "@/components/NoteSearch"
import { useTagFilter } from "@/components/NoteTags"
import { PaneDivider } from "@/components/PaneDivider"
import { MoveDialog } from "@/components/placement/LocationPicker"
import {
  PlacementProvider,
  usePlacement,
} from "@/components/placement/PlacementProvider"
import { RemovalDialog } from "@/components/placement/RemovalDialog"
import AppSidebar from "@/components/Sidebar/AppSidebar"
import { DirectoryBreadcrumbs } from "@/components/Sidebar/DirectoryBreadcrumbs"
import { Button } from "@/components/ui/button"
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar"
import useAuth, { isLoggedIn } from "@/hooks/useAuth"
import { useNoteLocation } from "@/lib/noteNavigation"

const titles: Record<string, import("i18next").ParseKeys> = {
  "/": "nav.newNote",
  "/trash": "nav.trash",
  "/records": "nav.records",
  "/settings": "nav.settings",
  "/admin": "nav.accounts",
  "/threads": "nav.threads",
}

export const Route = createFileRoute("/_layout")({
  component: Layout,
  beforeLoad: () => {
    if (!isLoggedIn()) throw redirect({ to: "/login" })
  },
})

function Layout() {
  const { user } = useAuth()
  const { t } = useTranslation()
  if (!user)
    return (
      <div className="list-message" role="status">
        {t("note.loading")}
      </div>
    )
  return (
    <Studio
      key={user.id}
      owner={user.id}
      canChat={!!user.is_superuser}
      account={user.username ?? user.email ?? user.id}
    />
  )
}

function usePaneWidth(key: string, initial: number, min: number, max: number) {
  const [value, setValue] = useState(() => {
    try {
      const width = Number(localStorage.getItem(key))
      if (width >= min && width <= max) return width
    } catch {
      /* Storage is optional. */
    }
    return initial
  })
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(key, String(value))
      } catch {
        /* Keep the in-memory width. */
      }
    }, 180)
    return () => clearTimeout(timer)
  }, [key, value])
  return { value, min, max, onChange: setValue, reset: () => setValue(initial) }
}

function Studio({
  owner,
  account,
  canChat,
}: {
  owner: string
  account: string
  canChat: boolean
}) {
  const { t } = useTranslation()
  const chats = useChatHistory(owner, canChat)
  const [searchOpen, setSearchOpen] = useState(false)
  const [focus, setFocus] = useState(false)
  // 等待懒加载路由匹配完成再切换布局，避免重新挂载上一页的草稿。
  const selected = useRouterState({
    select: (s) =>
      s.matches[s.matches.length - 1]?.pathname ?? s.location.pathname,
  })
  const nav = usePaneWidth(`luma:nav-width:${owner}`, 232, 202, 310)
  const list = usePaneWidth(`luma:list-width:${owner}`, 302, 232, 410)
  const editor = selected === "/" || selected.startsWith("/n/")
  const focused = focus && editor
  useEffect(() => {
    if (!editor) setFocus(false)
  }, [editor])
  useEffect(() => {
    function keyboard(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        document.querySelector('[role="dialog"]')
      )
        return
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault()
        setSearchOpen(true)
      }
      if (event.key === "Escape") setFocus(false)
    }
    window.addEventListener("keydown", keyboard)
    return () => window.removeEventListener("keydown", keyboard)
  }, [])
  const openSearch = () => setSearchOpen(true)
  return (
    <SidebarProvider
      className="studio"
      data-focus={focused}
      style={
        {
          "--sidebar-width": `${nav.value}px`,
          "--sidebar-width-icon": "3.5rem",
          "--list-width": `${list.value}px`,
        } as CSSProperties
      }
    >
      <PlacementProvider
        key={owner}
        ownerId={owner}
        showNavigation={() => setFocus(false)}
      >
        <ExtensionConnection owner={owner} account={account} />
        <ChatHistoryContext value={chats}>
          <AppSidebar onSearch={openSearch} chat={selected === "/chat"} />
          <NavDivider {...nav} label={t("workspace.resizeNav")} />
          {selected === "/chat" ? (
            <SidebarInset className="min-w-0 h-dvh overflow-hidden">
              <Outlet />
            </SidebarInset>
          ) : (
            <Workspace
              path={selected}
              editor={editor}
              focus={focused}
              toggleFocus={() => setFocus(!focused)}
              onSearch={openSearch}
              list={list}
            />
          )}
        </ChatHistoryContext>
        {searchOpen && <NoteSearch close={() => setSearchOpen(false)} />}
        <MoveDialog />
        <RemovalDialog />
      </PlacementProvider>
    </SidebarProvider>
  )
}

function NavDivider(props: React.ComponentProps<typeof PaneDivider>) {
  const { open, isMobile } = useSidebar()
  return open && !isMobile ? <PaneDivider {...props} /> : null
}

function Workspace({
  path,
  editor,
  focus,
  toggleFocus,
  onSearch,
  list,
}: {
  path: string
  editor: boolean
  focus: boolean
  toggleFocus: () => void
  onSearch: () => void
  list: ReturnType<typeof usePaneWidth>
}) {
  const [leading, setLeading] = useState<HTMLDivElement | null>(null)
  const [trailing, setTrailing] = useState<HTMLDivElement | null>(null)
  const editorHeader = useMemo(
    () => ({ leading, trailing }),
    [leading, trailing],
  )
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { records, oldest, activeId: note, tree } = usePlacement()
  const search = useNoteLocation()
  const current = note && !records ? tree.notes.get(note) : undefined
  const folder = current?.folder_id ?? search.folder
  const directory = path.startsWith("/f/")
  const all = path === "/records"
  const unassigned = records === "unassigned" || undefined
  const listTitle = t(unassigned ? "placement.loose" : "nav.records")
  const { tag, filter } = useTagFilter()
  const notes = useNoteSummaries({
    tag,
    preview: true,
    unassigned,
    oldest,
    enabled: !!records,
  })
  const hasNotes = !!notes.data?.pages[0]?.items.length
  const split = !!records && (editor || hasNotes || !!unassigned || !!tag)
  const compose = () =>
    void navigate({
      to: "/",
      search: { draft: crypto.randomUUID() },
    })
  const focusLabel = t(focus ? "workspace.restore" : "workspace.focus")
  const title = directory
    ? t("nav.knowledge")
    : t(titles[path] ?? "nav.records")
  return (
    <EditorHeaderContext value={editorHeader}>
      <SidebarInset
        className="workspace min-w-0"
        data-view={
          editor ? "editor" : all ? "all" : directory ? "directory" : "other"
        }
        data-split={split}
      >
        <header className="studio-header">
          <SidebarTrigger className="md:hidden" aria-label={t("nav.toggle")} />
          {editor && (
            <Button
              asChild
              variant="ghost"
              size="icon-sm"
              className="back-list"
            >
              <Link
                {...(folder
                  ? {
                      to: "/f/$folderId" as const,
                      params: { folderId: folder },
                    }
                  : {
                      to: "/records" as const,
                      search: { unassigned: search.unassigned },
                    })}
                aria-label={t("workspace.back")}
                title={t("workspace.back")}
              >
                <ChevronLeft />
              </Link>
            </Button>
          )}
          {editor ? (
            <>
              <div ref={setLeading} className="min-w-0 flex-1" />
              <div ref={setTrailing} className="min-w-0 max-w-[52%]" />
              <Button
                variant="ghost"
                size="icon-sm"
                className="focus-toggle"
                aria-label={focusLabel}
                title={focusLabel}
                onClick={toggleFocus}
              >
                {focus ? <Minimize2 /> : <Maximize2 />}
              </Button>
            </>
          ) : (
            <>
              {all ? (
                <h1 className="records-title">{listTitle}</h1>
              ) : (
                <DirectoryBreadcrumbs
                  fallback={
                    <span className="truncate text-sm font-semibold">
                      {titles[path] ? title : "Items"}
                    </span>
                  }
                />
              )}
              {all && (
                <div className="ms-auto flex items-center gap-1">
                  {filter}
                  <NoteOrderButton />
                  <Button
                    className="mobile-search"
                    variant="ghost"
                    size="icon"
                    onClick={onSearch}
                    aria-label={t("search.label")}
                  >
                    <Search />
                  </Button>
                  <Button
                    className={hasNotes ? undefined : "mobile-compose"}
                    variant="ghost"
                    size="icon"
                    title={t("nav.newNote")}
                    aria-label={t("nav.newNote")}
                    onClick={compose}
                  >
                    <SquarePen />
                  </Button>
                </div>
              )}
            </>
          )}
        </header>
        {split && (
          <aside className="notes-pane" aria-label={t("records.list")}>
            <div className="notes-toolbar">
              <h1 className="me-auto truncate">{listTitle}</h1>
              {filter}
              <NoteOrderButton />
              <Button
                variant="ghost"
                size="icon-sm"
                title={t("nav.newNote")}
                aria-label={t("nav.newNote")}
                onClick={compose}
              >
                <SquarePen />
              </Button>
            </div>
            <div className="notes-scroll" key={unassigned ? "loose" : "all"}>
              <NoteList unassigned={unassigned} query={notes} selected={note} />
            </div>
            <NoteCount query={notes} />
            <PaneDivider {...list} label={t("workspace.resizeList")} />
          </aside>
        )}
        <div
          className="studio-stage"
          key={search.noteId ?? search.draft ?? search.folder ?? path}
        >
          <Outlet />
          {all &&
            (notes.isError && !hasNotes ? (
              <div role="alert" className="list-message">
                {t("note.loadFailed")}{" "}
                <Button variant="ghost" onClick={() => void notes.refetch()}>
                  {t("note.retry")}
                </Button>
              </div>
            ) : notes.isPending ? (
              <p role="status" className="list-message">
                {t("note.loading")}
              </p>
            ) : unassigned && !hasNotes ? (
              <p className="list-message">{t("placement.noLoose")}</p>
            ) : (
              <NotePlaceholder empty={!hasNotes} onCreate={compose} />
            ))}
        </div>
      </SidebarInset>
    </EditorHeaderContext>
  )
}
