import { useInfiniteQuery, useMutation, useQuery } from "@tanstack/react-query"
import Details, {
  DetailsContent,
  DetailsSummary,
} from "@tiptap/extension-details"
import { TaskItem, TaskList } from "@tiptap/extension-list"
import { TableKit } from "@tiptap/extension-table"
import { EditorContent, type JSONContent, useEditor } from "@tiptap/react"
import StarterKit from "@tiptap/starter-kit"
import { History, RotateCcw } from "lucide-react"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { ContentService } from "@/client"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import { getApiErrorMessage } from "@/utils"
import { ConversationBlock } from "./ConversationBlock"
import {
  InlineNoteImage,
  NoteCallout,
  NoteImage,
  NoteToc,
} from "./content/NoteContentBlocks"

function Preview({ body }: { body: JSONContent }) {
  const editor = useEditor({
    immediatelyRender: false,
    editable: false,
    content: body,
    extensions: [
      ConversationBlock,
      StarterKit.configure({ link: { openOnClick: false } }),
      TaskList,
      TaskItem.configure({ nested: true }),
      TableKit,
      Details,
      DetailsSummary,
      DetailsContent,
      NoteCallout,
      NoteImage,
      InlineNoteImage,
      NoteToc,
    ],
    editorProps: {
      attributes: {
        class:
          "space-y-2 break-words text-sm leading-6 [&_h1]:text-xl [&_h2]:text-lg [&_pre]:overflow-auto [&_pre]:rounded-md [&_pre]:bg-muted [&_pre]:p-3 [&_ul]:list-disc [&_ol]:list-decimal [&_li]:ms-5 [&_td]:border [&_th]:border [&_a]:underline",
      },
    },
  })
  return <EditorContent editor={editor} />
}

export function NoteHistory({
  owner,
  id,
  current,
  restore,
  close,
}: {
  owner: string
  id: string
  current: number
  restore: (version: number) => Promise<void>
  close: () => void
}) {
  const { t, i18n } = useTranslation()
  const [selected, setSelected] = useState<number>()
  const [confirm, setConfirm] = useState(false)
  const path = { content_id: id }
  const list = useInfiniteQuery({
    queryKey: ["history", owner, id],
    initialPageParam: 0,
    queryFn: async ({ pageParam, signal }) =>
      (
        await ContentService.historyList({
          path,
          query: { offset: pageParam, limit: 50 },
          signal,
        })
      ).data,
    getNextPageParam: (last, pages) =>
      last.length === 50 ? pages.length * 50 : undefined,
    refetchInterval: 15000,
  })
  const items = list.data?.pages.flat() ?? []
  const version = selected ?? items[0]?.version
  const detail = useQuery({
    queryKey: ["revision", owner, id, version],
    enabled: version !== undefined,
    queryFn: async ({ signal }) =>
      (
        await ContentService.historyDetail({
          path: { ...path, version: version! },
          signal,
        })
      ).data,
  })
  const action = useMutation({
    mutationFn: restore,
    onSuccess: () => {
      toast.success(t("library.restored"))
      close()
    },
    onError: (error) => toast.error(getApiErrorMessage(error)),
  })
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !action.isPending) close()
      }}
    >
      <DialogContent
        className="max-h-[88dvh] gap-3 overflow-auto sm:max-w-3xl"
        showCloseButton={!action.isPending}
      >
        <DialogTitle className="flex items-center gap-2">
          <History className="size-5" />
          {t("library.history")}
        </DialogTitle>
        <DialogDescription>{t("library.historyHelp")}</DialogDescription>
        <div className="grid gap-3 sm:grid-cols-[13rem_minmax(0,1fr)]">
          <div className="flex max-h-[49dvh] gap-1 overflow-auto sm:flex-col">
            {items.map((item) => (
              <button
                type="button"
                key={item.version}
                aria-pressed={item.version === version}
                disabled={action.isPending}
                onClick={() => {
                  setSelected(item.version)
                  setConfirm(false)
                }}
                className="flex min-w-36 shrink-0 flex-col gap-1 rounded-lg px-3 py-2 text-start text-sm hover:bg-muted aria-pressed:bg-accent aria-pressed:text-accent-foreground"
              >
                <span className="font-medium">
                  {t("library.version", { number: item.version })}{" "}
                  {item.version === current ? t("library.current") : ""}
                </span>
                <time
                  className="text-xs text-muted-foreground"
                  dateTime={item.created_at}
                >
                  {new Date(item.created_at).toLocaleString(i18n.language)}
                </time>
              </button>
            ))}
            {list.hasNextPage && (
              <Button
                variant="ghost"
                disabled={list.isFetchingNextPage}
                onClick={() => void list.fetchNextPage()}
              >
                {t("note.loadMore")}
              </Button>
            )}
          </div>
          <article className="h-[42dvh] min-w-0 overflow-auto rounded-lg border p-4 sm:h-[49dvh]">
            {list.isError || detail.isError ? (
              <button
                type="button"
                onClick={() =>
                  void (list.isError ? list.refetch() : detail.refetch())
                }
              >
                {t("library.unavailable")}
              </button>
            ) : detail.data ? (
              <>
                <h2 className="mb-4 break-words text-xl font-semibold">
                  {detail.data.title || t("note.untitled")}
                </h2>
                <Preview key={version} body={detail.data.body as JSONContent} />
              </>
            ) : (
              <p role="status">{t("note.loading")}</p>
            )}
          </article>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {confirm && (
            <p className="me-auto text-sm text-muted-foreground">
              {t("library.restoreHelp")}
            </p>
          )}
          <Button
            variant="ghost"
            disabled={action.isPending}
            onClick={() => (confirm ? setConfirm(false) : close())}
          >
            {t("library.cancel")}
          </Button>
          <Button
            disabled={
              !version ||
              !detail.data ||
              action.isPending ||
              current === version
            }
            onClick={() => {
              if (!version) return
              if (confirm) action.mutate(version)
              else {
                setSelected(version)
                setConfirm(true)
              }
            }}
          >
            <RotateCcw />
            {t(confirm ? "library.confirmRestore" : "library.restore")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
