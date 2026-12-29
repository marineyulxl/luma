import { Search, X } from "lucide-react"
import { useDeferredValue, useState } from "react"
import { useTranslation } from "react-i18next"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { ConversationReader, MessageResults } from "./ConversationReader"
import { NoteList, useNoteSummaries } from "./NoteList"
import { useTagFilter } from "./NoteTags"

export function NoteSearch({ close }: { close: () => void }) {
  const { t } = useTranslation()
  const [target, setTarget] = useState<{ note: string; message: string }>()
  const [value, setValue] = useState("")
  const term = useDeferredValue(value.trim())
  const { filter, tag } = useTagFilter()
  const query = useNoteSummaries({
    term: term || undefined,
    tag,
    preview: true,
  })
  if (target)
    return <ConversationReader {...target} close={() => setTarget(undefined)} />
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <DialogContent
        showCloseButton={false}
        aria-describedby={undefined}
        className="note-search top-[min(18dvh,9rem)] translate-y-0 gap-0 overflow-hidden rounded-2xl p-0"
      >
        <DialogTitle className="sr-only">
          {t("workspace.resultSearch")}
        </DialogTitle>
        <label className="flex items-center gap-3 border-b py-4 ps-5 pe-14">
          <Search className="size-5 text-muted-foreground" />
          <input
            type="search"
            className="min-w-0 flex-1 bg-transparent [&::-webkit-search-cancel-button]:appearance-none outline-none"
            aria-label={t("workspace.resultSearch")}
            placeholder={t("workspace.searchHint")}
            maxLength={255}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(event) => {
              if (
                event.nativeEvent.isComposing ||
                (event.key !== "ArrowDown" && event.key !== "Enter")
              )
                return
              const first = event.currentTarget
                .closest('[role="dialog"]')
                ?.querySelector<HTMLAnchorElement>(".note-row")
              event.preventDefault()
              if (event.key === "ArrowDown") first?.focus()
              else if (value.trim() === term) first?.click()
            }}
          />
        </label>
        <button
          type="button"
          onClick={close}
          aria-label={t("workspace.closeSearch")}
          className="absolute right-3 top-3 grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-muted"
        >
          <X className="size-4" />
        </button>
        <div className="max-h-[min(56dvh,28rem)] overflow-y-auto p-2">
          {!term && !tag && (
            <h3 className="note-group">{t("workspace.recent")}</h3>
          )}
          <MessageResults setTarget={setTarget} term={term} tag={tag} />
          <NoteList query={query} term={term} onSelect={close} search />
        </div>
        <div className="flex items-center justify-between border-t px-4 py-2 text-xs text-muted-foreground">
          <span>{t("library.navigate")}</span>
          {filter}
        </div>
      </DialogContent>
    </Dialog>
  )
}
