import { useInfiniteQuery } from "@tanstack/react-query"
import { Link } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { client } from "@/client/client.gen"
import useAuth from "@/hooks/useAuth"

type NotePage = {
  items: { id: string; title: string }[]
  next_cursor: string | null
}
export function useNoteSummaries({
  space,
  category,
  title,
}: {
  space?: string
  category?: string
  title?: string
} = {}) {
  const { user } = useAuth()
  return useInfiniteQuery({
    queryKey: ["notes", user?.id, space, category, title],
    initialPageParam: 0,
    queryFn: async ({ pageParam, signal }) =>
      (
        await client.get<{ 200: NotePage }, unknown, true>({
          url: "/api/v1/contents",
          query: {
            space_id: space,
            category_id: category,
            title,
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

export function NoteList({
  space,
  category,
}: {
  space?: string
  category?: string
}) {
  const { t } = useTranslation()
  const query = useNoteSummaries({ space, category })
  if (!query.data)
    return (
      <p role={query.isError ? "alert" : "status"}>
        {t(query.isError ? "note.loadFailed" : "note.loading")}
      </p>
    )
  const items = query.data.pages.flatMap((page) => page.items)
  return (
    <div>
      <ul>
        {items.map((note) => (
          <li key={note.id}>
            <Link
              to="/"
              search={{ note: note.id }}
              className="block border-b p-3 hover:bg-accent"
            >
              {note.title || t("note.untitled")}
            </Link>
          </li>
        ))}
        {!items.length && <li>{t("note.noNotes")}</li>}
      </ul>
      {query.isError && <p role="alert">{t("note.loadFailed")}</p>}
      {query.hasNextPage && (
        <button
          type="button"
          disabled={query.isFetchingNextPage}
          onClick={() => query.fetchNextPage()}
        >
          {t(query.isFetchingNextPage ? "note.loading" : "note.loadMore")}
        </button>
      )}
    </div>
  )
}
