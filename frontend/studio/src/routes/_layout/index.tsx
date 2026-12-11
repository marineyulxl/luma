import { useQuery, useQueryClient } from "@tanstack/react-query"
import { createFileRoute, Navigate } from "@tanstack/react-router"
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
import { isAxiosError } from "axios"
import {
  Bold,
  Check,
  CloudAlert,
  Code,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  List,
  ListOrdered,
  Loader2,
  Minus,
  Quote,
  Redo2,
  SquareCode,
  Strikethrough,
  Underline,
  Undo2,
} from "lucide-react"
import { type CSSProperties, useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { z } from "zod"
import { client } from "@/client/client.gen"
import { LastEditedTime } from "@/components/Common/LastEditedTime"
import { EditorHeaderSlot } from "@/components/EditorHeaderSlot"
import { NoteCodeBlock } from "@/components/NoteCodeBlock"
import { NoteCallout, NoteImage, NoteToc } from "@/components/NoteContentBlocks"
import { NoteLinkDialog } from "@/components/NoteLinkDialog"
import { NoteSlashMenu } from "@/components/NoteSlashMenu"
import { NoteTableMenu } from "@/components/NoteTableMenu"
import { DirectoryBreadcrumbs } from "@/components/Sidebar/DirectoryBreadcrumbs"
import useAuth from "@/hooks/useAuth"
import { useNoteImageInsertion } from "@/hooks/useNoteImageInsertion"
import { readLastStudioPage, rememberStudioPage } from "@/lib/lastStudioPage"
import { getApiErrorCode } from "@/utils"

type SavedNote = { id: string; version: number; updated_at: string }

const noteSearch = z.object({
  note: z.uuid().optional().catch(undefined),
  space: z.uuid().optional().catch(undefined),
  category: z.uuid().optional().catch(undefined),
  draft: z.uuid().optional().catch(undefined),
  resume: z.boolean().optional().catch(undefined),
})

export const Route = createFileRoute("/_layout/")({
  validateSearch: (search) => noteSearch.parse(search),
  component: NewNote,
})

function NewNote() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const search = Route.useSearch()
  if (!user) return <p role="status">{t("note.loading")}</p>
  if (!search.note && !search.space && !search.draft) {
    const last = readLastStudioPage(user.id)
    if (last && "note" in last) {
      return <Navigate replace to="/" search={{ ...last, resume: true }} />
    }
    return (
      <Navigate
        replace
        to="/records"
        search={last && { ...last, resume: true }}
      />
    )
  }

  return (
    <NoteEditor
      key={`${user.id}:${search.note ?? search.draft ?? "new"}:${search.space}:${search.category}`}
    />
  )
}
function NoteEditor() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const { space, category, note, resume } = Route.useSearch()
  const cache = useQueryClient()
  const titleElement = useRef<HTMLDivElement>(null)
  const request = useRef(crypto.randomUUID())
  const firstPayload = useRef<{ title: string; body: JSONContent } | null>(null)
  const persisted = useRef<{ id: string; version: number } | null>(null)
  const lastSaved = useRef("")
  const busy = useRef(false)
  const hydrated = useRef(false)
  const [revision, setRevision] = useState(0)
  const [updatedAt, setUpdatedAt] = useState<string>()
  const [saveState, setSaveState] = useState("idle")
  const [saveErrorCode, setSaveErrorCode] = useState<string>()
  const [saveFeedback, setSaveFeedback] = useState(0)
  const saveNow = useRef<(manual?: boolean) => void>(() => {})
  const [title, setTitle] = useState("")
  const [linkOpen, setLinkOpen] = useState(false)
  const { chooser, insert: insertImages } = useNoteImageInsertion()
  const editor: Editor | null = useEditor({
    editable: !note,
    onUpdate: () => setRevision((value) => value + 1),
    extensions: [
      StarterKit.configure({ codeBlock: false }),
      NoteCodeBlock,
      NoteSlashMenu.configure({
        onAction: (action) => {
          if (action === "image") chooser.current?.click()
          else setLinkOpen(true)
        },
      }),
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
      Markdown.configure({ markedOptions: { gfm: true } }),
      TableKit.configure({
        table: {
          renderWrapper: true,
          HTMLAttributes: {
            class:
              "my-3 border-collapse [&_td]:min-w-24 [&_th]:min-w-24 [&_td]:border [&_th]:border [&_td]:px-2 [&_th]:px-2 [&_td]:align-top [&_th]:text-start [&_th]:bg-muted [&_td]:border-border [&_th]:border-border",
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
      handlePaste(view, event): boolean {
        const clipboard = event.clipboardData
        if (
          !clipboard ||
          !editor?.isEditable ||
          view.state.selection.$from.parent.type.spec.code
        )
          return false
        const images = Array.from(clipboard.files).filter((file) =>
          file.type.startsWith("image/"),
        )
        if (images.length) {
          void insertImages(editor, images, view.state.selection.from)
          return true
        }

        const markdown = editor.markdown
        if (!markdown) return false
        const html = clipboard.getData("text/html")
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
          return editor.commands.insertContent(content)
        } catch {
          return false
        }
      },
      attributes: {
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": t("note.body"),
        class:
          "min-h-72 [&_.tableWrapper]:overflow-x-auto px-2 py-1 leading-7 outline-none [&_ul]:list-disc [&_ol]:list-decimal [&_li]:ms-6 [&_h1]:text-2xl [&_h2]:text-xl [&_h3]:text-lg [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-semibold [&_blockquote]:border-s-2 [&_blockquote]:ps-3 [&_hr]:my-3 [&_hr]:border-border [&_pre]:rounded-md [&_pre]:bg-muted [&_pre]:p-3 [&>:is(h1,h2,h3,h4,h5,h6).is-empty]:before:pointer-events-none [&>:is(h1,h2,h3,h4,h5,h6).is-empty]:before:float-start [&>:is(h1,h2,h3,h4,h5,h6).is-empty]:before:h-0 [&>:is(h1,h2,h3,h4,h5,h6).is-empty]:before:text-muted-foreground [&>:is(h1,h2,h3,h4,h5,h6).is-empty]:before:content-[attr(data-placeholder)]",
      },
    },
  })
  const saved = useQuery({
    queryKey: ["note", user?.id, note],
    enabled: !!note,
    queryFn: async () =>
      (
        await client.get<
          {
            200: SavedNote & {
              title: string
              body: JSONContent
              space_id: string | null
              category_id: string | null
            }
          },
          unknown,
          true
        >({ url: `/api/v1/contents/${note}` })
      ).data,
  })
  useEffect(() => {
    if (saved.data && editor && !hydrated.current) {
      editor.commands.setContent(saved.data.body)
      editor.setEditable(true)
      hydrated.current = true
      persisted.current = { id: saved.data.id, version: saved.data.version }
      if (user) rememberStudioPage(user.id, { note: saved.data.id })
      lastSaved.current = JSON.stringify({
        title: saved.data.title,
        body: editor.getJSON(),
      })
      setUpdatedAt(saved.data.updated_at)
      setSaveState("saved")
      setTitle(saved.data.title)
      if (titleElement.current)
        titleElement.current.textContent = saved.data.title
    }
  }, [saved.data, editor, user])
  const canEdit = !note || hydrated.current
  saveNow.current = async (manual = false) => {
    if (!editor || !canEdit || busy.current) return
    const payload = {
      title: titleElement.current?.textContent ?? title,
      body: editor.getJSON(),
    }
    const serialized = JSON.stringify(payload)
    if (serialized === lastSaved.current) {
      if (manual) {
        setSaveState("current")
        setSaveFeedback((value) => value + 1)
      }
      return
    }
    if (
      !persisted.current &&
      !editor.getText().trim() &&
      !payload.title.trim() &&
      !editor.$node("image")
    )
      return
    busy.current = true
    setSaveState("saving")
    try {
      const current = persisted.current
      if (!current && !firstPayload.current) firstPayload.current = payload
      const submitted = current ? payload : firstPayload.current!
      const { data } = current
        ? await client.patch<{ 200: SavedNote }, unknown, true>({
            url: `/api/v1/contents/${current.id}`,
            body: { ...payload, expected_version: current.version },
            headers: { "Content-Type": "application/json" },
          })
        : await client.post<{ 201: SavedNote }, unknown, true>({
            url: "/api/v1/contents",
            body: {
              ...submitted,
              space_id: space ?? null,
              category_id: category ?? null,
              request_id: request.current,
            },
            headers: { "Content-Type": "application/json" },
          })
      persisted.current = data
      if (user && !editor.isDestroyed) {
        rememberStudioPage(user.id, { note: data.id })
      }
      setUpdatedAt(data.updated_at)
      lastSaved.current = current ? serialized : JSON.stringify(submitted)
      setSaveState("saved")
      void cache.invalidateQueries({ queryKey: ["notes"] })
      // A completed request must never replace the live editor with its older snapshot.
      setRevision((value) => value + 1)
    } catch (error) {
      setSaveErrorCode(getApiErrorCode(error))
      setSaveState("error")
    } finally {
      busy.current = false
    }
  }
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
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (!editor) return
      const value = JSON.stringify({
        title: titleElement.current?.textContent ?? "",
        body: editor.getJSON(),
      })
      if (
        value !== lastSaved.current &&
        (editor.getText().trim() ||
          titleElement.current?.textContent ||
          editor.$node("image"))
      )
        event.preventDefault()
    }
    window.addEventListener("keydown", keydown)
    window.addEventListener("beforeunload", beforeUnload)
    return () => {
      window.removeEventListener("keydown", keydown)
      window.removeEventListener("beforeunload", beforeUnload)
    }
  }, [editor])
  const saveErrorKeys = {
    category_requires_space: "note.errors.category_requires_space",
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
  const formatting = useEditorState({
    editor,
    selector: ({ editor }) => ({
      empty: editor?.isEmpty ?? true,
      bold: editor?.isActive("bold") ?? false,
      italic: editor?.isActive("italic") ?? false,
      bullets: editor?.isActive("bulletList") ?? false,
      numbers: editor?.isActive("orderedList") ?? false,
      heading1: editor?.isActive("heading", { level: 1 }) ?? false,
      heading2: editor?.isActive("heading", { level: 2 }) ?? false,
      heading3: editor?.isActive("heading", { level: 3 }) ?? false,
      underline: editor?.isActive("underline") ?? false,
      strike: editor?.isActive("strike") ?? false,
      code: editor?.isActive("code") ?? false,
      quote: editor?.isActive("blockquote") ?? false,
      codeBlock: editor?.isActive("codeBlock") ?? false,
      inTable: editor?.isActive("table") ?? false,
      canUndo: editor?.can().undo() ?? false,
      canRedo: editor?.can().redo() ?? false,
    }),
  })
  const headerTitle =
    title.trim() || t(note || updatedAt ? "note.untitled" : "nav.newNote")

  if (saved.isError) {
    const status = isAxiosError(saved.error)
      ? saved.error.response?.status
      : null
    if (resume && (status === 404 || status === 403)) {
      return <Navigate replace to="/records" />
    }
    return <p role="alert">{t("note.loadFailed")}</p>
  }

  return (
    <section className="mx-auto flex w-full max-w-3xl flex-col gap-5 py-6">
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
                    attrs: { href: `/?note=${encodeURIComponent(id)}` },
                  },
                ],
              })
              .run()
          }}
        />
      )}
      <title>{`${title.trim() || t("note.untitled")} | ${t("brand.name")}`}</title>
      <EditorHeaderSlot side="leading">
        <DirectoryBreadcrumbs
          note={{
            spaceId: note ? saved.data?.space_id : space,
            categoryId: note ? saved.data?.category_id : category,
            title: headerTitle,
          }}
          fallback={
            <div className="truncate text-sm font-medium">{headerTitle}</div>
          }
        />
      </EditorHeaderSlot>
      <EditorHeaderSlot side="trailing">
        <div className="flex min-h-6 flex-wrap items-center justify-end gap-x-3 gap-y-1 py-1 text-xs text-muted-foreground">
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
              onClick={() => saveNow.current()}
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
        </div>
      </EditorHeaderSlot>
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
      <div>
        <div className="mb-3 flex flex-wrap gap-1 border-b px-1 pb-2">
          {[
            {
              label: "heading1" as const,
              icon: Heading1,
              active: formatting?.heading1,
              disabled: false,
              apply: () =>
                editor?.chain().focus().toggleHeading({ level: 1 }).run(),
            },
            {
              label: "heading2" as const,
              icon: Heading2,
              active: formatting?.heading2,
              disabled: false,
              apply: () =>
                editor?.chain().focus().toggleHeading({ level: 2 }).run(),
            },
            {
              label: "heading3" as const,
              icon: Heading3,
              active: formatting?.heading3,
              disabled: false,
              apply: () =>
                editor?.chain().focus().toggleHeading({ level: 3 }).run(),
            },
            {
              label: "underline" as const,
              icon: Underline,
              active: formatting?.underline,
              disabled: false,
              apply: () => editor?.chain().focus().toggleUnderline().run(),
            },
            {
              label: "strike" as const,
              icon: Strikethrough,
              active: formatting?.strike,
              disabled: false,
              apply: () => editor?.chain().focus().toggleStrike().run(),
            },
            {
              label: "code" as const,
              icon: Code,
              active: formatting?.code,
              disabled: false,
              apply: () => editor?.chain().focus().toggleCode().run(),
            },
            {
              label: "quote" as const,
              icon: Quote,
              active: formatting?.quote,
              disabled: false,
              apply: () => editor?.chain().focus().toggleBlockquote().run(),
            },
            {
              label: "codeBlock" as const,
              icon: SquareCode,
              active: formatting?.codeBlock,
              disabled: false,
              apply: () => editor?.chain().focus().toggleCodeBlock().run(),
            },
            {
              label: "divider" as const,
              icon: Minus,
              active: undefined,
              disabled: false,
              apply: () => editor?.chain().focus().setHorizontalRule().run(),
            },
            {
              label: "undo" as const,
              icon: Undo2,
              active: undefined,
              disabled: !formatting?.canUndo,
              apply: () => editor?.chain().focus().undo().run(),
            },
            {
              label: "redo" as const,
              icon: Redo2,
              active: undefined,
              disabled: !formatting?.canRedo,
              apply: () => editor?.chain().focus().redo().run(),
            },
            {
              label: "bold" as const,
              icon: Bold,
              active: formatting?.bold,
              disabled: false,
              apply: () => editor?.chain().focus().toggleBold().run(),
            },
            {
              label: "italic" as const,
              icon: Italic,
              active: formatting?.italic,
              disabled: false,
              apply: () => editor?.chain().focus().toggleItalic().run(),
            },
            {
              label: "bullets" as const,
              icon: List,
              active: formatting?.bullets,
              disabled: false,
              apply: () => editor?.chain().focus().toggleBulletList().run(),
            },
            {
              label: "numbers" as const,
              icon: ListOrdered,
              active: formatting?.numbers,
              disabled: false,
              apply: () => editor?.chain().focus().toggleOrderedList().run(),
            },
          ].map(({ label, icon: Icon, active, apply, disabled }) => (
            <button
              key={label}
              type="button"
              aria-label={t(`note.format.${label}`)}
              aria-pressed={active}
              disabled={!canEdit || !editor || disabled}
              title={t(`note.format.${label}`)}
              onMouseDown={(event) => event.preventDefault()}
              onClick={apply}
              className="grid size-8 place-items-center rounded hover:bg-accent aria-pressed:bg-accent disabled:opacity-40"
            >
              <Icon className="size-4" />
            </button>
          ))}
          {editor && canEdit && (
            <NoteTableMenu
              editor={editor}
              inTable={formatting?.inTable ?? false}
            />
          )}
        </div>
        <EditorContent
          editor={editor}
          data-empty={formatting?.empty}
          style={
            {
              "--note-placeholder": JSON.stringify(t("note.body")),
            } as CSSProperties
          }
          className="data-[empty=true]:[&_.tiptap>p:last-child:has(>br.ProseMirror-trailingBreak:only-child)]:before:pointer-events-none data-[empty=true]:[&_.tiptap>p:last-child:has(>br.ProseMirror-trailingBreak:only-child)]:before:float-start data-[empty=true]:[&_.tiptap>p:last-child:has(>br.ProseMirror-trailingBreak:only-child)]:before:h-0 data-[empty=true]:[&_.tiptap>p:last-child:has(>br.ProseMirror-trailingBreak:only-child)]:before:text-muted-foreground data-[empty=true]:[&_.tiptap>p:last-child:has(>br.ProseMirror-trailingBreak:only-child)]:before:content-[var(--note-placeholder)]"
        />
      </div>
    </section>
  )
}
