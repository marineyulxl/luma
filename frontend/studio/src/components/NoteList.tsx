import { useInfiniteQuery } from "@tanstack/react-query"
import { Link } from "@tanstack/react-router"
import { FileText, SquarePen } from "lucide-react"
import { useTranslation } from "react-i18next"
import { client } from "@/client/client.gen"
import { Button } from "@/components/ui/button"
import useAuth from "@/hooks/useAuth"
import "./NotePlaceholder.css"

type NotePage = {
  items: { id: string; title: string; updated_at: string; preview?: string }[]
  next_cursor: string | null
}

export function useNoteSummaries({
  space,
  category,
  title,
  preview = false,
  enabled = true,
}: {
  space?: string
  category?: string
  title?: string
  preview?: boolean
  enabled?: boolean
} = {}) {
  const { user } = useAuth()
  return useInfiniteQuery({
    queryKey: ["notes", user?.id, space, category, title, preview],
    enabled: !!user && enabled,
    initialPageParam: 0,
    queryFn: async ({ pageParam, signal }) =>
      (
        await client.get<{ 200: NotePage }, unknown, true>({
          url: "/api/v1/contents",
          query: {
            space_id: space,
            category_id: category,
            title,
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

export function NoteList({
  query,
  space,
  category,
  selected,
  onSelect,
  search = false,
}: {
  query: Notes
  space?: string
  category?: string
  selected?: string
  onSelect?: () => void
  search?: boolean
}) {
  const { t, i18n } = useTranslation()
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
            <li key={note.id}>
              {!search &&
                (index === 0 ||
                  period(new Date(items[index - 1].updated_at)) !== group) && (
                  <h3 className="note-group">{t(group)}</h3>
                )}
              <Link
                to="/"
                search={{ note: note.id, space, category }}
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
                  if (!search) link?.click()
                }}
              >
                <span className="flex min-w-0 items-center gap-2">
                  {search && (
                    <FileText className="size-4 shrink-0 text-muted-foreground" />
                  )}
                  <strong className="min-w-0 flex-1 truncate">{name}</strong>
                  <time dateTime={note.updated_at}>
                    {edited >= yesterday
                      ? time.format(edited)
                      : date.format(edited)}
                  </time>
                </span>
                {note.preview && (
                  <span className="note-preview">{note.preview}</span>
                )}
              </Link>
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
