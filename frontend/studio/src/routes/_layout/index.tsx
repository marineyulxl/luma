import { useQuery, useQueryClient } from "@tanstack/react-query"
import { createFileRoute, Navigate, useBlocker } from "@tanstack/react-router"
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
import { Check, CloudAlert, Loader2 } from "lucide-react"
import { type CSSProperties, useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { z } from "zod"
import {
  type ContentDetail,
  ContentService,
  type Document_Input,
} from "@/client"
import { LastEditedTime } from "@/components/Common/LastEditedTime"
import { EditorHeaderSlot } from "@/components/EditorHeaderSlot"
import { NoteCodeBlock } from "@/components/NoteCodeBlock"
import { NoteCallout, NoteImage, NoteToc } from "@/components/NoteContentBlocks"
import { NoteLinkDialog } from "@/components/NoteLinkDialog"
import { NoteSlashMenu } from "@/components/NoteSlashMenu"
import { NoteTableView } from "@/components/NoteTableView"
import { NoteToolbar } from "@/components/NoteToolbar"
import { NoteBlockStyle } from "@/components/noteBlockActions"
import { LocationButton } from "@/components/placement/LocationPicker"
import { Subnotes } from "@/components/placement/NoteBranches"
import { type Location, outlineKey } from "@/components/placement/outline"
import { usePlacement } from "@/components/placement/PlacementProvider"
import { DirectoryBreadcrumbs } from "@/components/Sidebar/DirectoryBreadcrumbs"
import useAuth from "@/hooks/useAuth"
import { useNoteImageInsertion } from "@/hooks/useNoteImageInsertion"
import {
  readLastStudioPage,
  rememberStudioPage,
  type SavedNotePage,
} from "@/lib/lastStudioPage"
import { noteOrigin, noteOriginSchema } from "@/lib/noteNavigation"
import { getApiErrorCode } from "@/utils"

const noteSearch = noteOriginSchema.extend({
  parent: z.uuid().optional().catch(undefined),
  note: z.uuid().optional().catch(undefined),
  draft: z.uuid().optional().catch(undefined),
  resume: z.boolean().optional().catch(undefined),
})

export const Route = createFileRoute("/_layout/")({
  validateSearch: (search) => noteSearch.parse(search),
  component: NewNote,
})

function ResumeNote(page: SavedNotePage) {
  return (
    <Navigate
      replace
      to="/"
      search={{ note: page.note, ...noteOrigin(page), resume: true }}
    />
  )
}

function NewNote() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const search = Route.useSearch()
  if (!user) return <p role="status">{t("note.loading")}</p>
  if (!search.note && !search.space && !search.draft) {
    const last = readLastStudioPage(user.id)
    if (last && "note" in last) {
      return <ResumeNote {...last} />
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
    <OpenNote
      ownerId={user.id}
      key={`${user.id}:${search.note ?? search.draft ?? "new"}:${search.space}:${search.category}`}
    />
  )
}

function OpenNote({ ownerId }: { ownerId: string }) {
  const { note, draft } = Route.useSearch()
  // Resolve a reloaded draft before mounting an editor and its navigation blocker.
  const [reopened] = useState(() => {
    if (note || !draft) return
    const last = readLastStudioPage(ownerId)
    if (last && "note" in last && last.draft === draft) return last
  })
  if (reopened) return <ResumeNote {...reopened} />
  return <NoteEditor />
}

function isNoteUnavailable(error: unknown) {
  const status = isAxiosError(error) ? error.response?.status : undefined
  return status === 403 || status === 404
}

function NoteEditor() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const search = Route.useSearch()
  const { space, category, parent, note, resume, draft } = search
  const placement = usePlacement()
  const [draftLocation, setDraftLocation] = useState<Location>({
    space_id: space ?? null,
    category_id: category ?? null,
    parent_note_id: parent ?? null,
  })
  const locationRef = useRef(draftLocation)
  const firstLocation = useRef<Location | null>(null)
  const cache = useQueryClient()
  const titleElement = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!note && window.matchMedia("(pointer: fine)").matches)
      titleElement.current?.focus()
  }, [note])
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
  const [linkOpen, setLinkOpen] = useState(false)
  const { chooser, insert: insertImages } = useNoteImageInsertion()
  const editor: Editor | null = useEditor({
    editable: !note,
    onUpdate: () => setRevision((value) => value + 1),
    extensions: [
      StarterKit.configure({
        codeBlock: false,
        dropcursor: {
          color: "var(--studio-blue)",
          width: 3,
          class: "note-block-drop",
        },
      }),
      NoteBlockStyle,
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
    retry: (failures, error) => !isNoteUnavailable(error) && failures < 3,
    queryFn: async () =>
      (await ContentService.read({ path: { content_id: note! } })).data,
  })
  useEffect(() => {
    if (saved.data && editor && !hydrated.current) {
      editor.commands.setContent(saved.data.body as JSONContent)
      editor.setEditable(true)
      hydrated.current = true
      persisted.current = saved.data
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
  }, [saved.data, editor])
  const savedId = saved.data?.id
  const ownerId = user?.id
  useEffect(() => {
    if (ownerId && savedId)
      rememberStudioPage(ownerId, { note: savedId, ...noteOrigin(search) })
  }, [ownerId, savedId, search])
  const canEdit = !note || hydrated.current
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
      !editor.$node("image")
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
      cache.setQueryData(["note", user?.id, data.id], data)
      if (user && !editor.isDestroyed) {
        rememberStudioPage(user.id, {
          note: data.id,
          draft,
          ...noteOrigin(search),
        })
        if (!current) {
          if (draft) placement.setSavedDraft({ draft, id: data.id })
          placement.reveal(data)
        }
      }
      setUpdatedAt(data.updated_at)
      lastSaved.current = current ? serialized : JSON.stringify(submitted)
      setSaveState("saved")
      void cache.invalidateQueries({ queryKey: ["notes", user?.id] })
      if (user && current?.title !== data.title)
        void cache.invalidateQueries({ queryKey: outlineKey(user.id) })
      // A completed request must never replace the live editor with its older snapshot.
      setRevision((value) => value + 1)
    } catch (error) {
      const code = getApiErrorCode(error)
      if (
        !persisted.current &&
        (code === "not_found" ||
          code === "invalid_location" ||
          code === "location_conflict" ||
          code === "category_requires_space")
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

  useBlocker({
    enableBeforeUnload: () => !!pending.current || !!readChanges(),
    shouldBlockFn: async ({ next }) => {
      if (next.pathname === "/login") return false
      if (pending.current) await pending.current
      if (!readChanges()) return false
      await saveNow.current()
      return !!readChanges() && !window.confirm(t("workspace.discard"))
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
  const empty = useEditorState({
    editor,
    selector: ({ editor }) => editor?.isEmpty ?? true,
  })
  const headerTitle =
    title.trim() || t(note || updatedAt ? "note.untitled" : "nav.newNote")

  function currentNote() {
    const base = persisted.current ?? saved.data
    if (!base) return
    const latest = placement.tree.notes.get(base.id)
    return latest && latest.location_version >= base.location_version
      ? latest
      : base
  }
  const active = currentNote()
  const location = active ?? draftLocation
  async function chooseLocation(to: Location) {
    // An in-flight POST fixes the first location. Move the resulting note by ID.
    if (!persisted.current && pending.current) await pending.current
    if (!persisted.current && firstPayload.current) await saveNow.current()
    const current = currentNote()
    if (current) await placement.move(current, to)
    else if (!firstPayload.current) {
      locationRef.current = to
      setDraftLocation(to)
      if (saveState === "error") setRevision((value) => value + 1)
    }
  }
  if (saved.isError && !saved.data) {
    if (resume && isNoteUnavailable(saved.error)) {
      return <Navigate replace to="/records" />
    }
    return <p role="alert">{t("note.loadFailed")}</p>
  }

  return (
    <section className="note-editor mx-auto flex w-full max-w-3xl flex-col">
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
        <div className="flex min-w-0 items-center gap-2">
          <LocationButton
            current={location}
            noteId={active?.id}
            disabled={!canEdit}
            choose={chooseLocation}
          />
          <DirectoryBreadcrumbs
            note={{
              spaceId: location.space_id,
              categoryId: location.category_id,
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
        {editor && canEdit && (
          <NoteToolbar
            editor={editor}
            image={() => chooser.current?.click()}
            link={() => setLinkOpen(true)}
          />
        )}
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
      </div>
      {active && <Subnotes note={active} />}
    </section>
  )
}
