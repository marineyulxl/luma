import { useQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import Placeholder from "@tiptap/extension-placeholder"
import { EditorContent, useEditor, useEditorState } from "@tiptap/react"
import StarterKit from "@tiptap/starter-kit"
import {
  Bold,
  Code,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  List,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  SquareCode,
  Strikethrough,
  Underline,
  Undo2,
} from "lucide-react"
import { type CSSProperties, useState } from "react"
import { useTranslation } from "react-i18next"
import { z } from "zod"

import { OrganizationService } from "@/client"
import { directoryKeys } from "@/components/Sidebar/directoryApi"
import useAuth from "@/hooks/useAuth"

const noteSearch = z.object({
  space: z.uuid().optional().catch(undefined),
  category: z.uuid().optional().catch(undefined),
})

export const Route = createFileRoute("/_layout/")({
  validateSearch: (search) => noteSearch.parse(search),
  component: NewNote,
})

function NewNote() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const { space, category } = Route.useSearch()
  const [title, setTitle] = useState("")
  const editor = useEditor({
    extensions: [
      StarterKit,
      Placeholder.configure({
        showOnlyCurrent: false,
        placeholder: ({ node }) =>
          node.type.name === "heading"
            ? t("note.headingPlaceholder", { level: node.attrs.level })
            : "",
      }),
    ],
    editorProps: {
      attributes: {
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": t("note.body"),
        class:
          "min-h-72 px-2 py-1 leading-7 outline-none [&_ul]:list-disc [&_ol]:list-decimal [&_li]:ms-6 [&_h1]:text-2xl [&_h2]:text-xl [&_h3]:text-lg [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-semibold [&_blockquote]:border-s-2 [&_blockquote]:ps-3 [&_hr]:my-3 [&_hr]:border-border [&_pre]:rounded-md [&_pre]:bg-muted [&_pre]:p-3 [&>:is(h1,h2,h3,h4,h5,h6).is-empty]:before:pointer-events-none [&>:is(h1,h2,h3,h4,h5,h6).is-empty]:before:float-start [&>:is(h1,h2,h3,h4,h5,h6).is-empty]:before:h-0 [&>:is(h1,h2,h3,h4,h5,h6).is-empty]:before:text-muted-foreground [&>:is(h1,h2,h3,h4,h5,h6).is-empty]:before:content-[attr(data-placeholder)]",
      },
    },
  })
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
      canUndo: editor?.can().undo() ?? false,
      canRedo: editor?.can().redo() ?? false,
    }),
  })
  const destination = useQuery({
    queryKey: [...directoryKeys.noteDestination(user?.id), space, category],
    enabled: Boolean(user && space),
    retry: false,
    queryFn: async ({ signal }) => {
      if (!space) throw new Error("Missing space")
      if (!category) {
        const { data } = await OrganizationService.spacesDetail({
          path: { space_id: space },
          signal,
        })
        return data.name
      }
      const [spaceResponse, categoryResponse] = await Promise.all([
        OrganizationService.spacesDetail({ path: { space_id: space }, signal }),
        OrganizationService.categoriesDetail({
          path: { category_id: category },
          signal,
        }),
      ])
      if (categoryResponse.data.space_id !== space)
        throw new Error("Category belongs to another space")
      return `${spaceResponse.data.name} / ${categoryResponse.data.name}`
    },
  })
  return (
    <section className="mx-auto flex w-full max-w-3xl flex-col gap-5 py-6">
      <title>{`${title.trim() || t("note.untitled")} | ${t("brand.name")}`}</title>
      {space && (
        <p role="status" className="px-2 text-sm text-muted-foreground">
          {destination.data
            ? t("note.destination", { name: destination.data })
            : t(
                destination.isError
                  ? "note.destinationUnavailable"
                  : "spaces.loading",
              )}
        </p>
      )}
      {/* biome-ignore lint/a11y/useSemanticElements: The note title is edited as document text. */}
      <div
        role="textbox"
        tabIndex={0}
        contentEditable="plaintext-only"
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
              disabled={!editor || disabled}
              title={t(`note.format.${label}`)}
              onMouseDown={(event) => event.preventDefault()}
              onClick={apply}
              className="grid size-8 place-items-center rounded hover:bg-accent aria-pressed:bg-accent disabled:opacity-40"
            >
              <Icon className="size-4" />
            </button>
          ))}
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
      {(title.trim() || formatting?.empty === false) && (
        <p role="status" className="text-sm text-muted-foreground">
          {t("note.unsaved")}
        </p>
      )}
    </section>
  )
}
