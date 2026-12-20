import { type Editor, useEditorState } from "@tiptap/react"
import {
  Bold,
  Check,
  ChevronDown,
  Code,
  Ellipsis,
  Heading1,
  Heading2,
  Heading3,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  ListTodo,
  Minus,
  Pilcrow,
  Quote,
  Redo2,
  SquareCode,
  Strikethrough,
  Underline,
  Undo2,
} from "lucide-react"
import { useTranslation } from "react-i18next"
import { NoteTableMenu } from "@/components/NoteTableMenu"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import "./NoteToolbar.css"

export function NoteToolbar({
  editor,
  image,
  link,
}: {
  editor: Editor
  image: () => void
  link: () => void
}) {
  const { t } = useTranslation()
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      heading: e.getAttributes("heading").level as number | undefined,
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      strike: e.isActive("strike"),
      code: e.isActive("code"),
      bullets: e.isActive("bulletList"),
      numbers: e.isActive("orderedList"),
      tasks: e.isActive("taskList"),
      inTable: e.isActive("table"),
      undo: e.can().undo(),
      redo: e.can().redo(),
    }),
  })
  const chain = () => editor.chain().focus()
  const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl+"
  const emphasis = [
    {
      icon: Bold,
      label: t("note.format.bold"),
      active: state.bold,
      action: () => chain().toggleBold().run(),
      key: "B",
    },
    {
      icon: Italic,
      label: t("note.format.italic"),
      active: state.italic,
      action: () => chain().toggleItalic().run(),
      key: "I",
    },
    {
      icon: Underline,
      label: t("note.format.underline"),
      active: state.underline,
      action: () => chain().toggleUnderline().run(),
      key: "U",
    },
  ]
  const lists = [
    {
      icon: List,
      label: t("note.format.bullets"),
      active: state.bullets,
      action: () => chain().toggleBulletList().run(),
    },
    {
      icon: ListOrdered,
      label: t("note.format.numbers"),
      active: state.numbers,
      action: () => chain().toggleOrderedList().run(),
    },
    {
      icon: ListTodo,
      label: t("note.blocks.task"),
      active: state.tasks,
      action: () => chain().toggleTaskList().run(),
    },
  ]
  const extra = [
    {
      icon: Strikethrough,
      label: t("note.format.strike"),
      active: state.strike,
      action: () => chain().toggleStrike().run(),
    },
    {
      icon: Code,
      label: t("note.format.code"),
      active: state.code,
      action: () => chain().toggleCode().run(),
    },
    {
      icon: Quote,
      label: t("note.format.quote"),
      action: () => chain().toggleBlockquote().run(),
    },
    {
      icon: SquareCode,
      label: t("note.format.codeBlock"),
      action: () => chain().toggleCodeBlock().run(),
    },
    {
      icon: Minus,
      label: t("note.format.divider"),
      action: () => chain().setHorizontalRule().run(),
    },
    { icon: ImagePlus, label: t("note.blocks.image"), action: image },
    { icon: Link2, label: t("note.blocks.link"), action: link },
  ]
  const headings = [
    t("workspace.paragraph"),
    t("note.format.heading1"),
    t("note.format.heading2"),
    t("note.format.heading3"),
  ]
  const level = state.heading ?? 0
  return (
    <fieldset
      className="format-strip"
      data-in-table={state.inTable}
      aria-label={t("workspace.toolbar")}
    >
      <DropdownMenu>
        <DropdownMenuTrigger
          className="style-picker"
          aria-label={t("workspace.textStyle")}
          title={t("workspace.textStyle")}
        >
          {headings[level] ?? `H${level}`}
          <ChevronDown className="size-3" />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          onCloseAutoFocus={(e) => e.preventDefault()}
        >
          {[Pilcrow, Heading1, Heading2, Heading3].map((Icon, i) => (
            <DropdownMenuItem
              key={headings[i]}
              onSelect={() =>
                i
                  ? chain()
                      .setHeading({ level: i as 1 | 2 | 3 })
                      .run()
                  : chain().setParagraph().run()
              }
            >
              <Icon />
              {headings[i]}
              {level === i && <Check className="ms-auto" />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <span className="format-rule" />
      {emphasis.map(({ icon: Icon, label, active, action, key }) => (
        <button
          key={label}
          type="button"
          aria-label={label}
          title={`${label}  ${mod}${key}`}
          aria-pressed={active}
          onMouseDown={(e) => e.preventDefault()}
          onClick={action}
        >
          <Icon />
        </button>
      ))}
      <span className="format-rule" />
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={t("workspace.lists")}
          title={t("workspace.lists")}
          aria-pressed={lists.some((x) => x.active)}
        >
          {state.numbers ? (
            <ListOrdered />
          ) : state.tasks ? (
            <ListTodo />
          ) : (
            <List />
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent onCloseAutoFocus={(e) => e.preventDefault()}>
          {lists.map(({ icon: Icon, label, active, action }) => (
            <DropdownMenuItem key={label} onSelect={action}>
              <Icon />
              {label}
              {active && <Check className="ms-auto" />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <NoteTableMenu editor={editor} inTable={state.inTable} />
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={t("workspace.more")}
          title={t("workspace.more")}
        >
          <Ellipsis />
        </DropdownMenuTrigger>
        <DropdownMenuContent onCloseAutoFocus={(e) => e.preventDefault()}>
          {extra.map(({ icon: Icon, label, action, active }) => (
            <DropdownMenuItem key={label} onSelect={action}>
              <Icon />
              {label}
              {active && <Check className="ms-auto" />}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            disabled={!state.undo}
            onSelect={() => chain().undo().run()}
          >
            <Undo2 />
            {t("note.format.undo")}
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={!state.redo}
            onSelect={() => chain().redo().run()}
          >
            <Redo2 />
            {t("note.format.redo")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <div className="format-history">
        <button
          type="button"
          title={t("note.format.undo")}
          aria-label={t("note.format.undo")}
          disabled={!state.undo}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => chain().undo().run()}
        >
          <Undo2 />
        </button>
        <button
          type="button"
          title={t("note.format.redo")}
          aria-label={t("note.format.redo")}
          disabled={!state.redo}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => chain().redo().run()}
        >
          <Redo2 />
        </button>
      </div>
    </fieldset>
  )
}
