import { type Editor, useEditorState } from "@tiptap/react"
import {
  Bold,
  Check,
  ChevronDown,
  Code,
  Ellipsis,
  GripVertical,
  Italic,
  List,
  ListOrdered,
  ListTodo,
  Redo2,
  Strikethrough,
  Underline,
  Undo2,
} from "lucide-react"
import { createPortal } from "react-dom"
import { useTranslation } from "react-i18next"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { blockCommand, headingCommands, listCommands } from "../noteCommands"
import { NoteTableMenu } from "../table/NoteTableMenu"
import { useNoteToolbar } from "./useNoteToolbar"
import "./NoteToolbar.css"

type ToolbarProps = {
  editor: Editor
  showBlocks: () => void
}

export function NoteToolbar({ editor, showBlocks }: ToolbarProps) {
  const { bubble, mode, setMenuOpen } = useNoteToolbar(editor)
  if (!mode) return null
  return createPortal(
    <div className="note-bubble" ref={bubble}>
      {mode === "table" ? (
        <div className="format-strip">
          <NoteTableMenu editor={editor} onOpenChange={setMenuOpen} />
        </div>
      ) : (
        <SelectionTools
          editor={editor}
          showBlocks={showBlocks}
          onOpenChange={setMenuOpen}
        />
      )}
    </div>,
    document.body,
  )
}

function SelectionTools({
  editor,
  showBlocks,
  onOpenChange,
}: ToolbarProps & { onOpenChange: (open: boolean) => void }) {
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
      bulletList: e.isActive("bulletList"),
      orderedList: e.isActive("orderedList"),
      taskList: e.isActive("taskList"),
      inTable: e.isActive("table"),
      undo: e.can().undo(),
      redo: e.can().redo(),
    }),
  })
  const menuProps = {
    onCloseAutoFocus: (event: Event) => event.preventDefault(),
    onEscapeKeyDown: () => editor.commands.focus(),
  }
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
  const lists = listCommands.map((item) => ({
    label: t(item.key),
    icon: item.icon,
    active: state[item.id],
    action: () => item.run(chain()).run(),
  }))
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
    ...(["blockquote", "codeBlock"] as const).map((id) => {
      const item = blockCommand(id)
      return {
        icon: item.icon,
        label: t(item.key),
        action: () => item.run(chain()).run(),
        active: undefined,
      }
    }),
  ]
  const headings = headingCommands.map((item) =>
    item.id === "paragraph" ? t("workspace.paragraph") : t(item.key),
  )
  const level = state.heading ?? 0
  return (
    <fieldset className="format-strip" aria-label={t("workspace.toolbar")}>
      <DropdownMenu modal={false} onOpenChange={onOpenChange}>
        <DropdownMenuTrigger
          className="style-picker"
          aria-label={t("workspace.textStyle")}
          title={t("workspace.textStyle")}
        >
          {headings[level] ?? `H${level}`}
          <ChevronDown className="size-3" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" {...menuProps}>
          {headingCommands.map(({ icon: Icon, id }, i) => (
            <DropdownMenuItem
              key={id}
              onSelect={() => blockCommand(id).run(chain()).run()}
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
      <DropdownMenu modal={false} onOpenChange={onOpenChange}>
        <DropdownMenuTrigger
          aria-label={t("workspace.lists")}
          title={t("workspace.lists")}
          aria-pressed={lists.some((x) => x.active)}
        >
          {state.orderedList ? (
            <ListOrdered />
          ) : state.taskList ? (
            <ListTodo />
          ) : (
            <List />
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent {...menuProps}>
          {lists.map(({ icon: Icon, label, active, action }) => (
            <DropdownMenuItem key={label} onSelect={action}>
              <Icon />
              {label}
              {active && <Check className="ms-auto" />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {state.inTable && (
        <NoteTableMenu editor={editor} onOpenChange={onOpenChange} />
      )}
      <DropdownMenu modal={false} onOpenChange={onOpenChange}>
        <DropdownMenuTrigger
          aria-label={t("workspace.more")}
          title={t("workspace.more")}
        >
          <Ellipsis />
        </DropdownMenuTrigger>
        <DropdownMenuContent {...menuProps}>
          <DropdownMenuItem onSelect={showBlocks}>
            <GripVertical />
            {t("note.blockMenu.menu")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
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
    </fieldset>
  )
}
