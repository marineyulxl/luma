import { type Editor, useEditorState } from "@tiptap/react"
import {
  Bold,
  Check,
  ChevronDown,
  Code,
  Ellipsis,
  GripVertical,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  ListTodo,
  Redo2,
  Strikethrough,
  Underline,
  Undo2,
} from "lucide-react"
import { useRef } from "react"
import { useTranslation } from "react-i18next"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { NoteBlockMenu } from "../block-menu/NoteBlockMenu"
import { blockCommand, headingCommands, listCommands } from "../noteCommands"
import { NoteTableMenu } from "../table/NoteTableMenu"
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
  const showBlocks = useRef<() => void>(null)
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
    ...(["blockquote", "codeBlock", "horizontalRule"] as const).map((id) => {
      const item = blockCommand(id)
      return {
        icon: item.icon,
        label: t(item.key),
        action: () => item.run(chain()).run(),
        active: undefined,
      }
    }),
    { icon: ImagePlus, label: t("note.blocks.image"), action: image },
    { icon: Link2, label: t("note.blocks.link"), action: link },
  ]
  const headings = headingCommands.map((item) =>
    item.id === "paragraph" ? t("workspace.paragraph") : t(item.key),
  )
  const level = state.heading ?? 0
  return (
    <>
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
        <DropdownMenu>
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
            <DropdownMenuItem onSelect={() => showBlocks.current?.()}>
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
      <NoteBlockMenu
        editor={editor}
        ref={showBlocks}
        external={(action) => (action === "image" ? image() : link())}
      />
    </>
  )
}
