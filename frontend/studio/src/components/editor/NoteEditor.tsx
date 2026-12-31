import { useQueryClient } from "@tanstack/react-query"
import { useBlocker, useNavigate } from "@tanstack/react-router"
import Details, {
  DetailsContent,
  DetailsSummary,
} from "@tiptap/extension-details"
import { TaskItem, TaskList } from "@tiptap/extension-list"
import Placeholder from "@tiptap/extension-placeholder"
import { TableKit } from "@tiptap/extension-table"
import { Markdown } from "@tiptap/markdown"
import type { Editor, JSONContent } from "@tiptap/react"
import { EditorContent, useEditor, useEditorState } from "@tiptap/react"
import StarterKit from "@tiptap/starter-kit"
import { Check, CloudAlert, GripVertical, Loader2 } from "lucide-react"
import { type CSSProperties, useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import {
  type ContentDetail,
  ContentService,
  type Document_Input,
  type NoteOutline,
} from "@/client"
import { LastEditedTime } from "@/components/Common/LastEditedTime"
import { NoteTags } from "@/components/NoteTags"
import { DraftNameInput } from "@/components/placement/DraftNameInput"
import {
  LocationButton,
  LocationDialog,
} from "@/components/placement/LocationPicker"
import {
  type Location,
  locationKey,
  outlineKey,
} from "@/components/placement/outline"
import { usePlacement } from "@/components/placement/PlacementProvider"
import { NoteMenu, TreeMenu } from "@/components/placement/TreeMenu"
import { DirectoryBreadcrumbs } from "@/components/Sidebar/DirectoryBreadcrumbs"
import {
  DialogContent as SnapshotContent,
  Dialog as SnapshotDialog,
  DialogTitle as SnapshotTitle,
} from "@/components/ui/dialog"
import { rememberStudioPage } from "@/lib/lastStudioPage"
import { createMarkdownOptions } from "@/lib/markdown"
import { type EditorContext, noteLink, noteOrigin } from "@/lib/noteNavigation"
import { getApiErrorCode } from "@/utils"
import { ConversationReader } from "../ConversationReader"
import { HtmlSnapshot } from "../HtmlSnapshot"
import { NoteBlockMenu } from "./block-menu/NoteBlockMenu"
import { longNoteBlocks, NoteBlockStyle } from "./block-menu/noteBlockActions"
import { ConversationBlock } from "./ConversationBlock"
import { CodeThemeProvider } from "./code-block/CodeThemeProvider"
import { inferCodeLanguage, pasteIntoCode } from "./code-block/clipboardCode"
import { NativeCodeBlock } from "./code-block/NativeCodeBlock"
import { clipboardImages } from "./content/clipboardImages"
import {
  InlineNoteImage,
  NoteCallout,
  NoteImage,
  NoteToc,
} from "./content/NoteContentBlocks"
import { NoteLinkDialog } from "./content/NoteLinkDialog"
import { NoteNavigation } from "./content/NoteNavigation"
import { useNoteImageInsertion } from "./content/useNoteImageInsertion"
import { EditorHeaderSlot } from "./EditorHeaderSlot"
import { exportMarkdown } from "./exportMarkdown"
import { NoteHistory } from "./NoteHistory"
import { NoteSlashMenu } from "./slash-menu/NoteSlashMenu"
import { NoteTableView } from "./table/NoteTableView"
import { NoteToolbar } from "./toolbar/NoteToolbar"
import "./NoteEditor.css"

type NoteEditorProps = {
  ownerId: string
  search: EditorContext
  noteId?: string
  saved?: ContentDetail
}

export default function NoteEditor({
  ownerId,
  noteId,
  search,
  saved,
}: NoteEditorProps) {
  const { t } = useTranslation()
  const { draft, folder } = search
  const placement = usePlacement()
  const navigate = useNavigate()
  const { draftLocation, draftParent, draftSlot } = placement
  const locationRef = useRef(draftLocation)
  const firstLocation = useRef<Location | null>(null)
  const cache = useQueryClient()
  const showBlocks = useRef<() => void>(null)
  const titleElement = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!noteId && !folder && window.matchMedia("(pointer: fine)").matches)
      titleElement.current?.focus()
  }, [noteId, folder])
  const request = useRef(crypto.randomUUID())
  const firstPayload = useRef<{ title: string; body: JSONContent } | null>(null)
  const persisted = useRef<ContentDetail | null>(null)
  const lastSaved = useRef("")
  const pending = useRef<Promise<void> | null>(null)
  const hydrated = useRef(false)
  const [revision, setRevision] = useState(0)
  const [updatedAt, setUpdatedAt] = useState<string>()
  const [saveState, setSaveState] = useState("idle")
  const [saveErrorCode, setSaveErrorCode] = useState<string>()
  const [saveFeedback, setSaveFeedback] = useState(0)
  const saveNow = useRef<(manual?: boolean) => Promise<void>>(async () => {})
  const [title, setTitle] = useState("")
  const [historyVersion, setHistoryVersion] = useState<number>()
  const [movingDraft, setMovingDraft] = useState(false)
  const [linkOpen, setLinkOpen] = useState(false)
  const { chooser, insert: insertImages } = useNoteImageInsertion()
  const openBlockMenu = () => showBlocks.current?.()
  const insertExternal = (action: "image" | "link") => {
    if (action === "image") chooser.current?.click()
    else setLinkOpen(true)
  }
  const [markdownExtension] = useState(() =>
    Markdown.configure(createMarkdownOptions()),
  )
  const editor: Editor | null = useEditor({
    // Suspense can delay the commit past Tiptap's cleanup of unmounted views.
    immediatelyRender: false,
    editable: !noteId,
    onUpdate: () => setRevision((value) => value + 1),
    extensions: [
      ConversationBlock,
      StarterKit.configure({
        codeBlock: false,
        dropcursor: {
          color: "var(--studio-blue)",
          width: 3,
          class: "note-block-drop",
        },
      }),
      NoteBlockStyle,
      NativeCodeBlock.configure({ enableTabIndentation: true, tabSize: 2 }),
      NoteSlashMenu.configure({ onAction: insertExternal }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Details.configure({
        persist: true,
        HTMLAttributes: {
          class:
            "my-3 flex gap-2 rounded-md border px-3 py-2 [&>div]:min-w-0 [&>div]:flex-1 [&_summary]:block",
        },
        renderToggleButton: ({ element, isOpen }) => {
          element.className =
            "relative z-10 w-6 shrink-0 self-start rounded text-muted-foreground hover:bg-muted"
          element.textContent = isOpen ? "▾" : "▸"
          element.setAttribute(
            "aria-label",
            t(isOpen ? "note.blocks.collapse" : "note.blocks.expand"),
          )
          element.setAttribute("aria-expanded", String(isOpen))
        },
      }),
      DetailsSummary,
      DetailsContent,
      NoteCallout,
      NoteToc,
      NoteImage,
      InlineNoteImage,
      markdownExtension,
      TableKit.configure({
        table: {
          renderWrapper: true,
          View: NoteTableView,
          resizable: true,
          cellMinWidth: 96,
          HTMLAttributes: {
            class:
              "border-collapse [&_td]:min-w-24 [&_th]:min-w-24 [&_td]:border [&_th]:border [&_td]:px-2 [&_th]:px-2 [&_td]:align-top [&_th]:text-start [&_th]:bg-muted [&_td]:border-border [&_th]:border-border",
          },
        },
      }),
      Placeholder.configure({
        showOnlyCurrent: false,
        placeholder: ({ node }) =>
          node.type.name === "heading"
            ? t("note.headingPlaceholder", { level: node.attrs.level })
            : "",
      }),
    ],
    editorProps: {
      handlePaste(view, event, slice): boolean {
        const clipboard = event.clipboardData
        if (!clipboard || !editor?.isEditable) return false
        if (view.state.selection.$from.parent.type.spec.code)
          return pasteIntoCode(view, clipboard, slice)
        const html = clipboard.getData("text/html")
        const { sources, fragment } = clipboardImages(clipboard, html)
        if (sources.length) {
          void insertImages(
            editor,
            sources,
            view.state.selection.from,
            fragment,
          )
          return true
        }

        const markdown = editor.markdown
        if (!markdown || html.includes("data-attachment-id")) return false
        if (
          /<(?:table|h[1-6]|li|blockquote|pre|b|strong|i|em|u|s|a|code|img)(?:\s|>)/i.test(
            html,
          )
        )
          return false
        const text = clipboard.getData("text/plain")
        if (!text.trim()) return false
        try {
          const content = markdown.parse(text).content
          // Plain paragraphs can use the normal paste path, which preserves whitespace.
          if (
            !content?.some(
              (node) =>
                node.type !== "paragraph" ||
                node.content?.some(
                  (child) => child.type !== "text" || child.marks?.length,
                ),
            )
          )
            return false
          for (const node of content) {
            if (node.type === "codeBlock" && !node.attrs?.language) {
              const language = inferCodeLanguage(node.content?.[0]?.text ?? "")
              if (language) node.attrs = { ...node.attrs, language }
            }
          }
          return editor.commands.insertContent(content)
        } catch {
          return false
        }
      },
      attributes: ({ doc }) => ({
        "data-long-note": String(doc.childCount >= longNoteBlocks),
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": t("workspace.paragraph"),
        class:
          "min-h-72 [&_.tableWrapper]:overflow-x-auto px-2 py-1 leading-7 outline-none [&_ul]:list-disc [&_ol]:list-decimal [&_li]:ms-6 [&_h1]:text-2xl [&_h2]:text-xl [&_h3]:text-lg [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-semibold [&_blockquote]:border-s-2 [&_blockquote]:ps-3 [&_hr]:my-3 [&_hr]:border-border [&_pre]:rounded-md [&_pre]:bg-muted [&_pre]:p-3 [&>:is(h1,h2,h3,h4,h5,h6).is-empty]:before:pointer-events-none [&>:is(h1,h2,h3,h4,h5,h6).is-empty]:before:float-start [&>:is(h1,h2,h3,h4,h5,h6).is-empty]:before:h-0 [&>:is(h1,h2,h3,h4,h5,h6).is-empty]:before:text-muted-foreground [&>:is(h1,h2,h3,h4,h5,h6).is-empty]:before:content-[attr(data-placeholder)]",
      }),
    },
  })
  useEffect(() => {
    if (!saved || !editor || hydrated.current) return
    // Strict Mode remounts EditorContent and resets its node views. Wait until
    // that cycle finishes so it only rebuilds the empty document.
    let cancelled = false
    queueMicrotask(() => {
      if (cancelled || editor.isDestroyed || hydrated.current) return
      editor
        .chain()
        .setMeta("addToHistory", false)
        .setContent(saved.body as JSONContent)
        .run()
      editor.setEditable(true)
      hydrated.current = true
      persisted.current = saved
      lastSaved.current = JSON.stringify({
        title: saved.title,
        body: editor.getJSON(),
      })
      setUpdatedAt(saved.updated_at)
      setSaveState("saved")
      setTitle(saved.title)
      if (titleElement.current) titleElement.current.textContent = saved.title
    })
    return () => {
      cancelled = true
    }
  }, [saved, editor])
  const canEdit = !noteId || hydrated.current
  const { renameId, setRenameId } = placement
  useEffect(() => {
    const element = titleElement.current
    if (
      !element ||
      !editor ||
      !canEdit ||
      !renameId ||
      (saved?.id ?? persisted.current?.id) !== renameId
    )
      return
    element.focus()
    window.getSelection()?.selectAllChildren(element)
    setRenameId(undefined)
  }, [renameId, setRenameId, editor, saved?.id, canEdit])
  const [reading, setReading] = useState(false)
  const savedId = saved?.id
  useEffect(() => {
    if (savedId)
      rememberStudioPage(ownerId, { note: savedId, ...noteOrigin(search) })
  }, [ownerId, savedId, search])
  const readChanges = () => {
    if (!editor || !canEdit || editor.isDestroyed) return null
    const payload = {
      title: titleElement.current?.textContent ?? title,
      body: editor.getJSON(),
    }
    if (
      !persisted.current &&
      !editor.getText().trim() &&
      !payload.title.trim() &&
      !editor.$node("image") &&
      !editor.$node("inlineImage")
    )
      return null
    const serialized = JSON.stringify(payload)
    return serialized !== lastSaved.current ? { payload, serialized } : null
  }
  const save = async (manual = false) => {
    if (!editor) return
    const changes = readChanges()
    if (!changes) {
      if (manual && persisted.current) {
        setSaveState("current")
        setSaveFeedback((value) => value + 1)
      }
      return
    }
    const { payload, serialized } = changes
    setSaveState("saving")
    try {
      const current = persisted.current
      if (!current && !firstPayload.current) {
        firstPayload.current = payload
        firstLocation.current = locationRef.current
      }
      const submitted = current ? payload : firstPayload.current!
      const document = { ...submitted, body: submitted.body as Document_Input }
      const { data } = current
        ? await ContentService.update({
            path: { content_id: current.id },
            body: { ...document, expected_version: current.version },
          })
        : await ContentService.create({
            body: {
              ...document,
              ...firstLocation.current,
              request_id: request.current,
            },
          })
      persisted.current = data
      cache.setQueryData(["note", ownerId, data.id], data)
      if (!editor.isDestroyed) {
        rememberStudioPage(ownerId, {
          note: data.id,
          draft,
          ...noteOrigin(search),
        })
        if (!current) {
          if (draft) placement.setSavedDraft({ draft, id: data.id })
          placement.reveal(data)
          // Keep the draft editor, selection and pending edits alive. Reloads
          // resolve the saved path directly instead of reopening the draft.
          void navigate({
            to: "/",
            search,
            state: { createdNote: data.id },
            mask: { ...noteLink(data.id, search), unmaskOnReload: true },
            replace: true,
            resetScroll: false,
            ignoreBlocker: true,
          })
        }
      }
      setUpdatedAt(data.updated_at)
      lastSaved.current = current ? serialized : JSON.stringify(submitted)
      setSaveState("saved")
      void cache.invalidateQueries({ queryKey: ["notes", ownerId] })
      if (!current || current.title !== data.title) {
        void cache.invalidateQueries({ queryKey: outlineKey(ownerId) })
      } else {
        // Body-only saves update the deletion version without reloading the tree.
        cache.setQueryData<NoteOutline>(
          outlineKey(ownerId),
          (outline) =>
            outline && {
              ...outline,
              notes: outline.notes.map((node) =>
                node.id === data.id && node.version < data.version
                  ? { ...node, version: data.version }
                  : node,
              ),
            },
        )
      }
      // A completed request must never replace the live editor with its older snapshot.
      setRevision((value) => value + 1)
    } catch (error) {
      const code = getApiErrorCode(error)
      if (
        !persisted.current &&
        (code === "not_found" ||
          code === "invalid_location" ||
          code === "location_conflict")
      ) {
        firstPayload.current = null
        firstLocation.current = null
      }
      setSaveErrorCode(code)
      setSaveState("error")
    }
  }
  saveNow.current = (manual = false) => {
    pending.current ??= save(manual).finally(() => {
      pending.current = null
    })
    return pending.current
  }

  const flushChanges = async () => {
    if (pending.current) await pending.current
    if (readChanges()) await saveNow.current()
    return !readChanges()
  }
  function changeTitle(next: string) {
    if (titleElement.current) titleElement.current.textContent = next
    setTitle(next)
  }
  const { flushNote, editorTitle } = placement
  useEffect(() => {
    if (canEdit && persisted.current) {
      editorTitle.current = {
        id: persisted.current.id,
        title,
        rename: async (next) => {
          changeTitle(next)
          // The editor owns retries and keeps the live title on save failure.
          await flushChanges()
        },
      }
    }
    flushNote.current = async () => {
      if (!editor || !canEdit || editor.isDestroyed || !(await flushChanges()))
        return
      return { note: persisted.current }
    }
    return () => {
      editorTitle.current = null
      flushNote.current = null
    }
  })
  useBlocker({
    enableBeforeUnload: () => !!pending.current || !!readChanges(),
    shouldBlockFn: async ({ next }) => {
      if (next.pathname === "/login") return false
      return !(await flushChanges()) && !window.confirm(t("workspace.discard"))
    },
  })
  useEffect(() => {
    void revision
    void title
    const timer = window.setTimeout(() => saveNow.current(), 1000)
    return () => window.clearTimeout(timer)
  }, [revision, title])
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault()
        saveNow.current(true)
      }
    }
    window.addEventListener("keydown", keydown)
    return () => {
      window.removeEventListener("keydown", keydown)
    }
  }, [])
  const saveErrorKeys = {
    location_conflict: "apiErrors.location_conflict",
    duplicate_tags: "note.errors.duplicate_tags",
    duplicate_attachments: "note.errors.duplicate_attachments",
    empty_note: "note.errors.empty_note",
    version_conflict: "note.errors.version_conflict",
    note_image_unavailable: "note.blocks.imageUnavailable",
    invalid_location: "note.errors.invalid_location",
    not_found: "note.errors.not_found",
  } as const
  const saveErrorMessage = t(
    saveErrorCode && Object.keys(saveErrorKeys).includes(saveErrorCode)
      ? saveErrorKeys[saveErrorCode as keyof typeof saveErrorKeys]
      : "note.saveFailed",
  )
  const empty = useEditorState({
    editor,
    selector: ({ editor }) => editor?.isEmpty ?? true,
  })
  const headerTitle =
    title.trim() || t(noteId || updatedAt ? "note.untitled" : "nav.newNote")

  function currentNote() {
    const base = persisted.current ?? saved
    if (!base) return
    const latest = placement.tree.notes.get(base.id)
    return latest && latest.location_version >= base.location_version
      ? latest
      : base
  }
  async function showHistory() {
    if (!(await flushChanges()) || !persisted.current) {
      toast.error(t("library.busy"))
      return
    }
    setHistoryVersion(persisted.current.version)
  }
  async function restore(version: number) {
    const previous = persisted.current
    if (
      !editor ||
      !previous ||
      previous.version !== historyVersion ||
      readChanges() ||
      pending.current
    )
      throw new Error(t("library.diff"))
    const { data } = await ContentService.restoreRevision({
      path: { content_id: previous.id, version },
      body: { expected_version: previous.version },
    })
    cache.setQueryData(["note", ownerId, data.id], data)
    void placement.refreshCollections()
    void cache.invalidateQueries({ queryKey: ["history", ownerId, data.id] })
    if (editor.isDestroyed) return
    if (previous !== persisted.current || readChanges())
      throw new Error(t("library.diff"))
    editor.commands.setContent(data.body as JSONContent, { emitUpdate: false })
    changeTitle(data.title)
    persisted.current = data
    lastSaved.current = JSON.stringify({
      title: data.title,
      body: editor.getJSON(),
    })
    setUpdatedAt(data.updated_at)
    setSaveState("saved")
    setHistoryVersion(undefined)
  }
  const active = currentNote()
  const location = active ?? draftLocation
  const assigned = !!locationKey(location)
  async function chooseLocation(to: Location) {
    // An in-flight POST fixes the first location. Move the resulting note by ID.
    if (!persisted.current && pending.current) await pending.current
    if (!persisted.current && firstPayload.current) await saveNow.current()
    const current = currentNote()
    if (current) await placement.move(current, to)
    else if (!firstPayload.current) {
      locationRef.current = to
      placement.relocateDraft(to)
      if (saveState === "error") setRevision((value) => value + 1)
    }
  }

  return (
    <section className="note-editor mx-auto flex w-full max-w-3xl flex-col">
      {draftParent && draftSlot && (
        <DraftNameInput
          slot={draftSlot}
          title={title}
          onRename={changeTitle}
          onConfirm={() => editor?.commands.focus("start")}
        />
      )}
      <input
        ref={chooser}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        multiple
        hidden
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? [])
          event.currentTarget.value = ""
          if (editor)
            void insertImages(editor, files, editor.state.selection.from)
        }}
      />
      {historyVersion && active && (
        <NoteHistory
          owner={ownerId}
          id={active.id}
          current={historyVersion}
          restore={restore}
          close={() => setHistoryVersion(undefined)}
        />
      )}
      {linkOpen && editor && (
        <NoteLinkDialog
          onClose={() => {
            setLinkOpen(false)
            editor.commands.focus()
          }}
          onSelect={(id, label) => {
            setLinkOpen(false)
            editor
              .chain()
              .focus()
              .insertContent({
                type: "text",
                text: label,
                marks: [
                  {
                    type: "link",
                    attrs: { href: `/n/${encodeURIComponent(id)}` },
                  },
                ],
              })
              .run()
          }}
        />
      )}
      <title>{`${title.trim() || t("note.untitled")} | ${t("brand.name")}`}</title>
      <EditorHeaderSlot side="leading">
        <div className="flex min-w-0 items-center gap-2">
          {!assigned && (
            <LocationButton
              current={location}
              noteId={active?.id}
              disabled={!canEdit}
              choose={chooseLocation}
            />
          )}
          <DirectoryBreadcrumbs
            note={{
              folderId: location.folder_id,
              parents: placement.tree
                .trail(location)
                .flatMap((n) => (n.note ? [n.note] : [])),
              title: headerTitle,
            }}
            fallback={
              <div className="truncate text-sm font-medium">{headerTitle}</div>
            }
          />
        </div>
      </EditorHeaderSlot>
      <EditorHeaderSlot side="trailing">
        <div className="flex min-h-6 flex-wrap items-center justify-end gap-x-3 gap-y-1 py-1 text-xs text-muted-foreground">
          {saved?.html_snapshot && (
            <>
              <button
                type="button"
                className="hover:text-foreground"
                onClick={() => setReading(true)}
              >
                {t("reader.original")}
              </button>
              <SnapshotDialog open={reading} onOpenChange={setReading}>
                <SnapshotContent
                  aria-describedby={undefined}
                  className="flex max-h-[90dvh] flex-col gap-3 overflow-hidden sm:max-w-4xl"
                >
                  <SnapshotTitle className="truncate pe-10">
                    {t("reader.original")} · {saved.title}
                  </SnapshotTitle>
                  <div className="overflow-auto">
                    <HtmlSnapshot html={saved.html_snapshot} />
                  </div>
                  <button
                    type="button"
                    className="self-end text-sm"
                    onClick={() => setReading(false)}
                  >
                    {t("reader.back")}
                  </button>
                </SnapshotContent>
              </SnapshotDialog>
            </>
          )}
          {saved?.has_conversation && (
            <>
              <button
                type="button"
                className="hover:text-foreground"
                onClick={() => setReading(true)}
              >
                {t("reader.open")}
              </button>
              {reading && (
                <ConversationReader
                  key={saved.id}
                  note={saved.id}
                  close={() => setReading(false)}
                />
              )}
            </>
          )}
          {saveState !== "idle" && (
            <span
              key={saveFeedback}
              role="status"
              className="inline-flex min-w-0 items-center gap-1.5 [&>svg]:shrink-0 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-300"
            >
              {saveState === "saving" ? (
                <Loader2
                  aria-hidden
                  className="size-3.5 animate-spin motion-reduce:animate-none"
                />
              ) : saveState === "error" ? (
                <CloudAlert aria-hidden className="size-3.5" />
              ) : (
                <Check aria-hidden className="size-3.5" />
              )}
              {saveState === "error"
                ? saveErrorMessage
                : t(
                    saveState === "saving"
                      ? "note.saving"
                      : saveState === "current"
                        ? "note.upToDate"
                        : "note.autoSaved",
                  )}
            </span>
          )}
          {saveState === "error" && (
            <button
              type="button"
              className="underline underline-offset-2"
              onClick={() => void saveNow.current()}
            >
              {t("note.retry")}
            </button>
          )}
          {updatedAt && (
            <LastEditedTime
              updatedAt={updatedAt}
              className="hidden whitespace-nowrap sm:inline"
            />
          )}
          {editor && canEdit && <NoteNavigation editor={editor} />}
          {editor && canEdit && (
            <button
              type="button"
              className="note-touch-block"
              aria-haspopup="menu"
              aria-label={t("note.blockMenu.menu")}
              onClick={openBlockMenu}
            >
              <GripVertical className="size-4" />
            </button>
          )}
          {!active && assigned && canEdit && (
            <TreeMenu name={headerTitle} onMove={() => setMovingDraft(true)} />
          )}
          {active && editor && (
            <NoteMenu
              note={active}
              actions={{
                history: () => void showHistory(),
                exportMarkdown: () =>
                  void exportMarkdown(
                    editor,
                    titleElement.current?.textContent ?? title,
                    placement.tree.label(location),
                    active.id,
                    t,
                  ),
              }}
            />
          )}
        </div>
      </EditorHeaderSlot>
      {movingDraft && (
        <LocationDialog
          current={location}
          noteId={active?.id}
          choose={chooseLocation}
          close={() => setMovingDraft(false)}
        />
      )}
      {/* biome-ignore lint/a11y/useSemanticElements: The note title is edited as document text. */}
      <div
        ref={titleElement}
        role="textbox"
        tabIndex={0}
        contentEditable={canEdit ? "plaintext-only" : false}
        aria-label={t("note.title")}
        data-placeholder={t("note.title")}
        data-empty={!title}
        onInput={(event) => setTitle(event.currentTarget.textContent ?? "")}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.nativeEvent.isComposing) return
          event.preventDefault()
          editor?.commands.focus("start")
        }}
        className="min-h-10 w-full break-words px-2 py-1 text-3xl font-semibold outline-none data-[empty=true]:before:pointer-events-none data-[empty=true]:before:float-start data-[empty=true]:before:h-0 data-[empty=true]:before:text-muted-foreground data-[empty=true]:before:content-[attr(data-placeholder)]"
      />
      {active && <NoteTags id={active.id} key={active.id} />}
      <div>
        {editor && canEdit && (
          <>
            <NoteToolbar editor={editor} showBlocks={openBlockMenu} />
            <NoteBlockMenu
              editor={editor}
              ref={showBlocks}
              external={insertExternal}
            />
          </>
        )}
        <CodeThemeProvider ownerId={ownerId} key={ownerId}>
          <EditorContent
            editor={editor}
            data-empty={empty}
            style={
              {
                "--note-placeholder": JSON.stringify(t("note.body")),
              } as CSSProperties
            }
            className="relative data-[empty=true]:[&_.tiptap>p:last-child:has(>br.ProseMirror-trailingBreak:only-child)]:before:pointer-events-none data-[empty=true]:[&_.tiptap>p:last-child:has(>br.ProseMirror-trailingBreak:only-child)]:before:float-start data-[empty=true]:[&_.tiptap>p:last-child:has(>br.ProseMirror-trailingBreak:only-child)]:before:h-0 data-[empty=true]:[&_.tiptap>p:last-child:has(>br.ProseMirror-trailingBreak:only-child)]:before:text-muted-foreground data-[empty=true]:[&_.tiptap>p:last-child:has(>br.ProseMirror-trailingBreak:only-child)]:before:content-[var(--note-placeholder)]"
          />
        </CodeThemeProvider>
      </div>
    </section>
  )
}
