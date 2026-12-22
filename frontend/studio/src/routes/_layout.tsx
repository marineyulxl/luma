import {
  createFileRoute,
  Link,
  Outlet,
  redirect,
  useNavigate,
  useRouterState,
  useSearch,
} from "@tanstack/react-router"
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  ChevronLeft,
  Maximize2,
  Minimize2,
  Search,
  SquarePen,
} from "lucide-react"
import { type CSSProperties, useEffect, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { EditorHeaderContext } from "@/components/EditorHeaderSlot"
import {
  NoteList,
  NotePlaceholder,
  useNoteSummaries,
} from "@/components/NoteList"
import { NoteSearch } from "@/components/NoteSearch"
import { PaneDivider } from "@/components/PaneDivider"
import { MoveDialog } from "@/components/placement/LocationPicker"
import {
  PlacementProvider,
  usePlacement,
} from "@/components/placement/PlacementProvider"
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
  const { user } = useAuth()
  const { t } = useTranslation()
  if (!user)
    return (
      <div className="list-message" role="status">
        {t("note.loading")}
      </div>
    )
  return <Studio key={user.id} owner={user.id} />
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

function Studio({ owner }: { owner: string }) {
  const { t } = useTranslation()
  const [searchOpen, setSearchOpen] = useState(false)
  const [focus, setFocus] = useState(false)
  const selected = useRouterState({ select: (s) => s.location.pathname })
  const nav = usePaneWidth(`luma:nav-width:${owner}`, 232, 202, 310)
  const list = usePaneWidth(`luma:list-width:${owner}`, 302, 232, 410)
  const focused = focus && selected === "/"
  useEffect(() => {
    if (selected !== "/") setFocus(false)
  }, [selected])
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
        <AppSidebar onSearch={openSearch} />
        <NavDivider {...nav} label={t("workspace.resizeNav")} />
        <Workspace
          path={selected}
          focus={focused}
          toggleFocus={() => setFocus(!focused)}
          onSearch={openSearch}
          list={list}
        />
        {searchOpen && <NoteSearch close={() => setSearchOpen(false)} />}
        <MoveDialog />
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
  focus,
  toggleFocus,
  onSearch,
  list,
}: {
  path: string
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
  const { active, oldest, setOldest, activeId: note } = usePlacement()
  const search = useSearch({ strict: false })
  const changed =
    active &&
    search.space &&
    (active.parent_note_id ||
      active.space_id !== search.space ||
      (active.category_id ?? undefined) !== search.category)
  const space = changed ? undefined : search.space
  const category = changed ? undefined : search.category
  const unassigned =
    (!space && !active?.space_id && search.unassigned) || undefined
  const listTitle = t(
    unassigned
      ? "placement.loose"
      : space
        ? "workspace.listTitle"
        : "nav.records",
  )
  const orderLabel = t(oldest ? "placement.sortDesc" : "placement.sortAsc")
  const orderButton = (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={orderLabel}
      title={orderLabel}
      onClick={() => setOldest(!oldest)}
    >
      {oldest ? <ArrowUpNarrowWide /> : <ArrowDownWideNarrow />}
    </Button>
  )
  const editor = path === "/"
  const records = path === "/records"
  const all = records && !space
  const notes = useNoteSummaries({
    space,
    category,
    preview: true,
    unassigned,
    oldest,
    enabled: records || editor,
  })
  const count = notes.data?.pages.reduce((n, p) => n + p.items.length, 0) ?? 0
  const split = (records || editor) && !(all && !count && !unassigned)
  const compose = () =>
    void navigate({
      to: "/",
      search: { draft: crypto.randomUUID(), space, category },
    })
  const focusLabel = t(focus ? "workspace.restore" : "workspace.focus")
  const title = all ? listTitle : t(titles[path] ?? "nav.records")
  return (
    <EditorHeaderContext value={editorHeader}>
      <SidebarInset
        className="workspace min-w-0"
        data-view={
          editor ? "editor" : all ? "all" : records ? "directory" : "other"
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
                to="/records"
                search={{ space, category, unassigned }}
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
                <h1 className="records-title">{title}</h1>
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
                  {orderButton}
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
                    className={count ? undefined : "mobile-compose"}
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
              <h1 className="me-auto">{listTitle}</h1>
              {orderButton}
              <Button
                variant="ghost"
                size="icon-sm"
                title={t("nav.newNote")}
                aria-label={t(space ? "workspace.newInFolder" : "nav.newNote")}
                onClick={compose}
              >
                <SquarePen />
              </Button>
            </div>
            <div
              className="notes-scroll"
              key={category ?? space ?? (unassigned ? "loose" : "all")}
            >
              <NoteList
                unassigned={unassigned}
                query={notes}
                space={space}
                category={category}
                selected={note}
              />
            </div>
            {notes.data && (
              <div className="notes-count">
                {t(
                  notes.hasNextPage ? "workspace.countMore" : "workspace.count",
                  { count },
                )}
              </div>
            )}
            <PaneDivider {...list} label={t("workspace.resizeList")} />
          </aside>
        )}
        <div
          className="studio-stage"
          key={search.note ?? search.draft ?? search.space ?? path}
        >
          <Outlet />
          {all &&
            (notes.isError && !count ? (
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
            ) : unassigned && !count ? (
              <p className="list-message">{t("placement.noLoose")}</p>
            ) : (
              <NotePlaceholder empty={!count} onCreate={compose} />
            ))}
        </div>
      </SidebarInset>
    </EditorHeaderContext>
  )
}
