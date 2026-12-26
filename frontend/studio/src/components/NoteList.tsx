import { useInfiniteQuery } from "@tanstack/react-query"
import { Link } from "@tanstack/react-router"
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  FileText,
  FolderMinus,
  FolderOpen,
  SquarePen,
} from "lucide-react"
import { useTranslation } from "react-i18next"
import { ContentService } from "@/client"
import { NoteMenu } from "@/components/placement/TreeMenu"
import { Button } from "@/components/ui/button"
import useAuth from "@/hooks/useAuth"
import { usePlacement } from "./placement/PlacementProvider"
import "./NotePlaceholder.css"

export function useNoteSummaries({
  space,
  category,
  title,
  term,
  tag,
  preview = false,
  unassigned,
  oldest,
  enabled = true,
}: {
  space?: string
  category?: string
  title?: string
  term?: string
  tag?: string
  preview?: boolean
  oldest?: boolean
  unassigned?: boolean
  enabled?: boolean
} = {}) {
  const { user } = useAuth()
  return useInfiniteQuery({
    queryKey: [
      "notes",
      user?.id,
      space,
      category,
      title,
      term,
      tag,
      preview,
      unassigned,
      oldest,
    ],
    enabled: !!user && enabled,
    initialPageParam: 0,
    queryFn: async ({ pageParam, signal }) =>
      (
        await ContentService.listNotes({
          query: {
            space_id: space,
            unassigned,
            oldest_first: oldest || undefined,
            category_id: category,
            title,
            q: term,
            tag_id: tag,
            include_preview: preview || undefined,
            offset: pageParam,
            limit: 30,
          },
          signal,
        })
      ).data,
    getNextPageParam: (last) =>
      last.next_cursor === null ? undefined : Number(last.next_cursor),
  })
}

type Notes = ReturnType<typeof useNoteSummaries>

export function NoteOrderButton() {
  const { t } = useTranslation()
  const { oldest, setOldest } = usePlacement()
  const label = t(oldest ? "placement.sortDesc" : "placement.sortAsc")
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      title={label}
      onClick={() => setOldest((value) => !value)}
    >
      {oldest ? <ArrowUpNarrowWide /> : <ArrowDownWideNarrow />}
    </Button>
  )
}

export function NoteCount({
  query,
  compact = false,
}: {
  query: Notes
  compact?: boolean
}) {
  const { t } = useTranslation()
  if (!query.data) return null
  const count = query.data.pages.reduce((n, page) => n + page.items.length, 0)
  if (compact) {
    return (
      <span className="directory-count">
        {count}
        {query.hasNextPage && "+"}
      </span>
    )
  }
  return (
    <span className="notes-count">
      {t(query.hasNextPage ? "workspace.countMore" : "workspace.count", {
        count,
      })}
    </span>
  )
}

function Highlight({ text, term }: { text: string; term?: string }) {
  if (!term) return text
  const lower = text.toLowerCase()
  const target = term.toLowerCase()
  const parts = []
  let start = 0
  for (
    let i = lower.indexOf(target);
    i >= 0;
    i = lower.indexOf(target, start)
  ) {
    parts.push(
      text.slice(start, i),
      <mark
        key={i}
        className="rounded-sm bg-amber-200/70 text-inherit dark:bg-amber-500/35"
      >
        {text.slice(i, i + term.length)}
      </mark>,
    )
    start = i + term.length
  }
  return (
    <>
      {parts}
      {text.slice(start)}
    </>
  )
}

export function NoteList({
  query,
  space,
  category,
  selected,
  unassigned,
  onSelect,
  search = false,
  term,
}: {
  query: Notes
  space?: string
  category?: string
  selected?: string
  unassigned?: boolean
  onSelect?: () => void
  search?: boolean
  term?: string
}) {
  const { t, i18n } = useTranslation()
  const { tree, drag } = usePlacement()
  const records = !search && !space
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)
  const time = new Intl.DateTimeFormat(i18n.language, {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  })
  const date = new Intl.DateTimeFormat(i18n.language, {
    month: "short",
    day: "numeric",
  })
  const items = query.data?.pages.flatMap((page) => page.items) ?? []
  const period = (d: Date) =>
    d >= today
      ? "workspace.today"
      : d >= yesterday
        ? "workspace.yesterday"
        : "workspace.earlier"
  return (
    <div className="note-rows">
      {!query.isError && !items.length && (
        <p className="list-message" role="status">
          {t(
            query.isPending
              ? "note.loading"
              : search
                ? "workspace.noResults"
                : "note.noNotes",
          )}
        </p>
      )}
      <ul>
        {items.map((note, index) => {
          const edited = new Date(note.updated_at)
          const group = period(edited)
          const name = note.title.trim() || t("note.untitled")
          return (
            <li key={note.id} className="group/entry relative">
              {!search &&
                (index === 0 ||
                  period(new Date(items[index - 1].updated_at)) !== group) && (
                  <h3 className="note-group">{t(group)}</h3>
                )}
              <NoteMenu note={note} disabled={search}>
                <Link
                  to="/"
                  search={{
                    note: note.id,
                    space,
                    category,
                    unassigned,
                    from: records ? "records" : undefined,
                  }}
                  {...(!search ? drag.draggable(note) : {})}
                  aria-label={name}
                  data-selected={selected === note.id}
                  className="note-row"
                  onClick={onSelect}
                  onKeyDown={(event) => {
                    if (event.key !== "ArrowDown" && event.key !== "ArrowUp")
                      return
                    event.preventDefault()
                    const row = event.currentTarget.parentElement
                    const next =
                      event.key === "ArrowDown"
                        ? row?.nextElementSibling
                        : row?.previousElementSibling
                    const link = next?.querySelector("a")
                    if (search && !link && event.key === "ArrowUp") {
                      event.currentTarget
                        .closest('[role="dialog"]')
                        ?.querySelector("input")
                        ?.focus()
                    }
                    link?.focus()
                    if (records) link?.click()
                  }}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    {(search || space) && (
                      <FileText className="size-4 shrink-0 text-muted-foreground" />
                    )}
                    <strong className="min-w-0 flex-1 truncate">
                      <Highlight text={name} term={term} />
                    </strong>
                    <time dateTime={note.updated_at}>
                      {edited >= yesterday
                        ? time.format(edited)
                        : date.format(edited)}
                    </time>
                  </span>
                  {note.preview && (
                    <span className="note-preview">
                      <Highlight text={note.preview} term={term} />
                    </span>
                  )}
                  {(records || search) && (
                    <span className="note-location">
                      {note.space_id ? <FolderOpen /> : <FolderMinus />}
                      <span className="truncate">
                        {note.space_id
                          ? tree.label(note) || t("spaces.loading")
                          : [t("placement.loose"), tree.label(note)]
                              .filter(Boolean)
                              .join(" / ")}
                      </span>
                    </span>
                  )}
                </Link>
              </NoteMenu>
              {!search && (
                <NoteMenu
                  note={note}
                  buttonClass="absolute end-2 bottom-1.5 pointer-fine:opacity-0 group-hover/entry:opacity-100 group-focus-within/entry:opacity-100 data-[state=open]:opacity-100"
                />
              )}
            </li>
          )
        })}
      </ul>
      {query.isError && (
        <div className="list-message" role="alert">
          {t("note.loadFailed")}
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              void (query.isFetchNextPageError
                ? query.fetchNextPage()
                : query.refetch())
            }
          >
            {t("note.retry")}
          </Button>
        </div>
      )}
      {query.hasNextPage && !query.isError && (
        <Button
          variant="ghost"
          className="w-full"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          {t(query.isFetchingNextPage ? "note.loading" : "note.loadMore")}
        </Button>
      )}
    </div>
  )
}

export function NotePlaceholder({
  empty,
  onCreate,
}: {
  empty: boolean
  onCreate: () => void
}) {
  const { t } = useTranslation()
  return (
    <section aria-label={t("records.body")} className="note-placeholder">
      <div className="paper-mark" aria-hidden="true">
        <div className="paper-cover">
          <div className="paper-lines" />
        </div>
        <div className="paper-pencil" />
      </div>
      <h2>{t(empty ? "workspace.start" : "workspace.select")}</h2>
      <p>{t(empty ? "workspace.welcome" : "workspace.choose")}</p>
      {empty && (
        <Button onClick={onCreate} className="write-first">
          <SquarePen />
          {t("nav.newNote")}
        </Button>
      )}
    </section>
  )
}
