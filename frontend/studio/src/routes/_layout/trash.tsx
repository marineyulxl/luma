import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { FileText, RotateCcw, Trash2 } from "lucide-react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { ContentService, type ContentSummary } from "@/client"
import { usePlacement } from "@/components/placement/PlacementProvider"
import { Button } from "@/components/ui/button"
import { getApiErrorMessage } from "@/utils"

export const Route = createFileRoute("/_layout/trash")({ component: TrashPage })

function TrashPage() {
  const { t, i18n } = useTranslation()
  const { ownerId, setRemoval, refreshCollections, tree, loading, failed } =
    usePlacement()
  const cache = useQueryClient()
  const trash = useInfiniteQuery({
    queryKey: ["trash", ownerId],
    initialPageParam: 0,
    queryFn: async ({ pageParam, signal }) =>
      (
        await ContentService.listTrash({
          query: { cursor: pageParam, limit: 30 },
          signal,
        })
      ).data,
    getNextPageParam: (page) =>
      page.next_cursor === null ? undefined : Number(page.next_cursor),
  })
  const restore = useMutation({
    mutationFn: async (note: ContentSummary) =>
      (
        await ContentService.restore({
          path: { content_id: note.id },
          body: { expected_version: note.version },
        })
      ).data,
    onSuccess: ({ content, location_changed }) => {
      cache.setQueryData(["note", ownerId, content.id], content)
      toast.success(t(location_changed ? "trash.relocated" : "trash.restored"))
    },
    onError: (error) => toast.error(getApiErrorMessage(error)),
    onSettled: refreshCollections,
  })
  function restorePath(note: ContentSummary) {
    if (loading || failed)
      return t(loading ? "folders.loading" : "folders.loadFailed")
    const path =
      tree.label(note) ||
      tree.label({ ...note, parent_note_id: null }) ||
      t("placement.loose")
    return t("trash.destination", { path })
  }
  const items = trash.data?.pages.flatMap((page) => page.items) ?? []
  const date = new Intl.DateTimeFormat(i18n.language, {
    dateStyle: "medium",
    timeStyle: "short",
  })
  return (
    <section
      className="mx-auto w-full max-w-3xl px-5 py-7 md:p-8"
      aria-label={t("nav.trash")}
    >
      <h1 className="mb-2 text-2xl font-semibold">{t("nav.trash")}</h1>
      <p className="mb-5 text-sm text-muted-foreground">{t("trash.hint")}</p>
      {trash.isPending && <p role="status">{t("note.loading")}</p>}
      {trash.isSuccess && !items.length && (
        <p
          role="status"
          className="py-16 text-center text-sm text-muted-foreground"
        >
          {t("trash.empty")}
        </p>
      )}
      <ul className="divide-y">
        {items.map(({ content, deleted_at }) => {
          const destination = restorePath(content)
          return (
            <li
              key={content.id}
              className="flex flex-wrap items-center gap-2 py-3"
            >
              <FileText className="size-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1 basis-36">
                <p
                  className="truncate text-sm font-medium"
                  title={content.title}
                >
                  {content.title.trim() || t("note.untitled")}
                </p>
                <p
                  className="truncate text-xs text-muted-foreground"
                  title={destination}
                >
                  {destination}
                </p>
                <time
                  className="text-xs text-muted-foreground"
                  dateTime={deleted_at}
                >
                  {date.format(new Date(deleted_at))}
                </time>
              </div>
              <div className="ms-auto flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={restore.isPending}
                  onClick={() => restore.mutate(content)}
                >
                  <RotateCcw />
                  {t("trash.restore")}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-destructive hover:text-destructive"
                  disabled={restore.isPending}
                  onClick={() => setRemoval({ kind: "purge", item: content })}
                >
                  <Trash2 />
                  {t("trash.purge")}
                </Button>
              </div>
            </li>
          )
        })}
      </ul>
      {trash.isError ? (
        <div role="alert">
          {getApiErrorMessage(trash.error)}
          <Button variant="ghost" onClick={() => void trash.refetch()}>
            {t("note.retry")}
          </Button>
        </div>
      ) : (
        trash.hasNextPage && (
          <Button
            variant="outline"
            disabled={trash.isFetching}
            onClick={() => void trash.fetchNextPage()}
          >
            {t("note.loadMore")}
          </Button>
        )
      )}
    </section>
  )
}
