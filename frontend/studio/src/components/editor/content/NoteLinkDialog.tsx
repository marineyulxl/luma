import { useDeferredValue, useState } from "react"
import { useTranslation } from "react-i18next"
import { useNoteSummaries } from "@/components/NoteList"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"

export function NoteLinkDialog({
  onClose,
  onSelect,
  heading,
  description,
}: {
  heading?: string
  description?: string
  onClose: () => void
  onSelect: (id: string, title: string) => void
}) {
  const { t } = useTranslation()
  const [filter, setFilter] = useState("")
  const title = useDeferredValue(filter.trim())
  const query = useNoteSummaries({ title: title || undefined })
  const notes = query.data?.pages.flatMap((page) => page.items) ?? []

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{heading ?? t("note.blocks.link")}</DialogTitle>
          <DialogDescription>
            {description ?? t("note.blocks.chooseNote")}
          </DialogDescription>
        </DialogHeader>
        <Input
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          maxLength={255}
          aria-label={t("note.blocks.searchTitle")}
          placeholder={t("note.blocks.searchTitle")}
        />
        <div className="max-h-72 overflow-y-auto">
          {query.isError ? (
            <p role="alert" className="text-sm text-muted-foreground">
              {t("note.loadFailed")}
            </p>
          ) : query.isPending ? (
            <p role="status" className="text-sm text-muted-foreground">
              {t("note.loading")}
            </p>
          ) : notes.length ? (
            <ul>
              {notes.map((note) => (
                <li key={note.id}>
                  <button
                    type="button"
                    className="block w-full truncate rounded px-2 py-1.5 text-start text-sm hover:bg-accent"
                    onClick={() =>
                      onSelect(note.id, note.title || t("note.untitled"))
                    }
                  >
                    {note.title || t("note.untitled")}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p role="status" className="text-sm text-muted-foreground">
              {t("note.noNotes")}
            </p>
          )}
          {query.hasNextPage && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={query.isFetchingNextPage}
              onClick={() => void query.fetchNextPage()}
            >
              {t("note.loadMore")}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
