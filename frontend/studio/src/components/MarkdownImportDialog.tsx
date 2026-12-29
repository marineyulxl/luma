import { TaskItem, TaskList } from "@tiptap/extension-list"
import { TableKit } from "@tiptap/extension-table"
import { MarkdownManager } from "@tiptap/markdown"
import { getSchema, type JSONContent } from "@tiptap/react"
import StarterKit from "@tiptap/starter-kit"
import { FileText, FolderOpen, Loader2 } from "lucide-react"
import { useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { type Document_Input, IngestionService } from "@/client"
import { usePlacement } from "@/components/placement/PlacementProvider"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import { parseHtml } from "@/lib/htmlImport"
import { createMarkdownOptions } from "@/lib/markdown"
import { getApiErrorMessage } from "@/utils"

const extensions = [
  StarterKit,
  TaskList,
  TaskItem.configure({ nested: true }),
  TableKit,
]
const parser = new MarkdownManager({ extensions, ...createMarkdownOptions() })
const schema = getSchema(extensions)
type Entry = {
  file: File
  path: string
  status?: "imported" | "skipped" | "failed"
  error?: string
}

function asText(node: JSONContent): string {
  return node.text ?? node.content?.map(asText).join("") ?? ""
}

function parse(source: string, filename: string) {
  let markdown = source.replace(/\r\n/g, "\n")
  let title = ""
  const metadata = markdown.match(/^---\n([\s\S]*?)\n---(?:\n|$)/)
  if (metadata) {
    const key = metadata[1].match(/^title:\s*(.+)$/m)?.[1]?.trim()
    if (key) {
      title = key.replace(/^["']|["']$/g, "")
      if (key.startsWith('"')) {
        try {
          title = String(JSON.parse(key))
        } catch {
          /* YAML scalar */
        }
      }
      markdown = markdown.slice(metadata[0].length).trimStart()
    }
  }
  // Keep image references readable without loading external resources.
  const body = parser.parse(
    markdown.replace(
      /^([`~]{3,})[^\n]*\n[\s\S]*?^\1\s*$|!\[([^\]]*)\]\(([^)]+)\)/gm,
      (raw, code, alt, url) => (code ? raw : `\`${alt || "image"} (${url})\``),
    ),
  )
  const first = body.content?.[0]
  if (
    first?.type === "heading" &&
    first.attrs?.level === 1 &&
    (!title || asText(first) === title)
  ) {
    title = title || asText(first)
    body.content?.shift()
  }
  if (!body.content?.length) body.content = [{ type: "paragraph" }]
  schema.nodeFromJSON(body).check()
  return {
    title: title.trim() || filename.replace(/\.(md|markdown)$/i, ""),
    body: body as Document_Input,
  }
}

export default function MarkdownImportDialog({ close }: { close: () => void }) {
  const { t } = useTranslation()
  const { refreshCollections } = usePlacement()
  const [entries, setEntries] = useState<Entry[]>([])
  const [running, setRunning] = useState(false)
  const [batch, setBatch] = useState(() => crypto.randomUUID())
  const file = useRef<HTMLInputElement>(null)
  const folder = useRef<HTMLInputElement>(null)
  function choose(input: HTMLInputElement) {
    const files = Array.from(input.files ?? []).filter((item) =>
      /\.(md|markdown|html?)$/i.test(item.name),
    )
    input.value = ""
    if (!files.length) toast.info(t("library.noFiles"))
    setEntries(
      files.map((file) => ({
        file,
        path: file.webkitRelativePath || file.name,
      })),
    )
    setBatch(crypto.randomUUID())
  }
  async function run() {
    setRunning(true)
    try {
      for (const item of entries) {
        if (item.status && item.status !== "failed") continue
        let update: Partial<Entry>
        try {
          if (item.file.size > 2000000) throw new RangeError()
          const source = new TextDecoder("utf-8", { fatal: true }).decode(
            await item.file.arrayBuffer(),
          )
          const { data } = /\.html?$/i.test(item.file.name)
            ? await IngestionService.importHtml({
                body: {
                  batch_id: batch,
                  path: item.path,
                  ...parseHtml(source, item.file.name),
                },
              })
            : await IngestionService.importMarkdown({
                body: {
                  batch_id: batch,
                  path: item.path,
                  source,
                  ...parse(source, item.file.name),
                },
              })
          update = {
            status: data.skipped ? "skipped" : "imported",
            error: undefined,
          }
        } catch (e) {
          update = {
            status: "failed",
            error: getApiErrorMessage(e, t("library.invalid")),
          }
        }
        setEntries((rows) =>
          rows.map((entry) =>
            entry === item ? { ...entry, ...update } : entry,
          ),
        )
      }
      await refreshCollections()
    } finally {
      setRunning(false)
    }
  }
  const failed = entries.some((row) => row.status === "failed")
  const ready = entries.some((row) => !row.status)
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !running) close()
      }}
    >
      <DialogContent
        className="max-h-[88dvh] overflow-y-auto"
        showCloseButton={!running}
      >
        <DialogTitle>{t("library.import")}</DialogTitle>
        <DialogDescription>
          {t("library.guide")} {t("library.filesInfo")}
        </DialogDescription>
        <input
          hidden
          multiple
          type="file"
          ref={file}
          accept=".md,.markdown,.html,.htm"
          onChange={(e) => choose(e.currentTarget)}
        />
        <input
          hidden
          multiple
          type="file"
          ref={folder}
          {...{ webkitdirectory: "" }}
          onChange={(e) => choose(e.currentTarget)}
        />
        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="outline"
            disabled={running}
            onClick={() => file.current?.click()}
          >
            <FileText />
            {t("library.choose")}
          </Button>
          <Button
            variant="outline"
            disabled={running}
            onClick={() => folder.current?.click()}
          >
            <FolderOpen />
            {t("library.folder")}
          </Button>
        </div>
        {entries.length > 0 && (
          <>
            <ul className="max-h-[35dvh] divide-y overflow-y-auto text-sm">
              {entries.map(({ path, status, error, file }) => (
                <li
                  className="flex flex-wrap items-center gap-2 py-2"
                  key={path + file.lastModified}
                >
                  <span className="min-w-32 flex-1 break-all">{path}</span>
                  {status && (
                    <span
                      className={
                        error ? "text-destructive" : "text-muted-foreground"
                      }
                    >
                      {t(`library.${status}`)}
                    </span>
                  )}
                  {error && (
                    <p className="w-full text-xs text-destructive">{error}</p>
                  )}
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <span
                role="status"
                className="me-auto text-sm text-muted-foreground"
              >
                {entries.filter((item) => item.status).length} /{" "}
                {entries.length}
              </span>
              <Button variant="ghost" disabled={running} onClick={close}>
                {t(ready ? "library.cancel" : "library.done")}
              </Button>
              {(ready || failed || running) && (
                <Button disabled={running} onClick={() => void run()}>
                  {running ? (
                    <>
                      <Loader2 className="animate-spin" />
                      {t("library.working")}
                    </>
                  ) : failed ? (
                    t("library.retry")
                  ) : (
                    t("library.importNow", { count: entries.length })
                  )}
                </Button>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
