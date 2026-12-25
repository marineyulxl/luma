import { DragHandle } from "@tiptap/extension-drag-handle-react"
import type { Editor } from "@tiptap/react"
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  ClipboardCopy,
  Copy,
  GripVertical,
  IndentDecrease,
  IndentIncrease,
  Plus,
  Repeat2,
  Scissors,
  Trash2,
} from "lucide-react"
import {
  type Ref,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react"
import { useTranslation } from "react-i18next"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { commands, type Item } from "../noteCommands"
import {
  type Block,
  copyBlock,
  currentBlock,
  editBlock,
  indentOf,
  markBlock,
  maxIndent,
  runBlockCommand,
  textBlocks,
  valid,
} from "./noteBlockActions"
import "./NoteBlockMenu.css"

const position = { placement: "left-start" as const }
const insertOnly = new Set([
  "image",
  "link",
  "table",
  "horizontalRule",
  "noteToc",
])
const labeled = new Set(["callout", "details", "blockquote", ...insertOnly])
const palette = [...commands].sort((a, b) => rank(a) - rank(b))
function rank(item: Item) {
  if (/^h\d$/.test(item.id)) return 0
  if (insertOnly.has(item.id)) return 3
  return labeled.has(item.id) ? 2 : 1
}

type ChoiceProps = {
  block: Block
  add: boolean
  choose: (item: Item, add: boolean) => void
}

function Choices({ block, add, choose }: ChoiceProps) {
  const { t } = useTranslation()
  const { node } = block
  const current =
    node.type.name === "heading" ? `h${node.attrs.level}` : node.type.name
  return (
    <div className="block-choices">
      {palette.map((item) => {
        if (!add && insertOnly.has(item.id)) return null
        const Icon = item.icon
        const wide = labeled.has(item.id)
        const heading = rank(item) === 0
        return (
          <DropdownMenuItem
            key={item.id}
            title={t(item.key)}
            aria-label={t(item.key)}
            data-current={!add && current === item.id}
            className={
              wide ? "choice-wide" : heading ? "choice-heading" : "choice-icon"
            }
            onSelect={() => {
              if (add || current !== item.id) choose(item, add)
            }}
          >
            <Icon aria-hidden />
            {wide && t(item.key)}
          </DropdownMenuItem>
        )
      })}
    </div>
  )
}

type Panel = "convert" | "add" | "indent"
type OpenPanel = (panel: Panel) => void
function PanelButton({ panel, show }: { panel: Panel; show: OpenPanel }) {
  const { t } = useTranslation()
  const Icon =
    panel === "add" ? Plus : panel === "convert" ? Repeat2 : IndentIncrease
  return (
    <DropdownMenuItem
      onSelect={(event) => {
        event.preventDefault()
        show(panel)
      }}
    >
      <Icon />
      {t(`note.blockMenu.${panel}`)}
      <ChevronRight className="ml-auto" />
    </DropdownMenuItem>
  )
}
function ChoiceSubmenu({
  block,
  add,
  choose,
  show,
}: ChoiceProps & { show?: OpenPanel }) {
  const { t } = useTranslation()
  const Icon = add ? Plus : Repeat2
  if (show) return <PanelButton panel={add ? "add" : "convert"} show={show} />
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <Icon />
        {t(add ? "note.blockMenu.add" : "note.blockMenu.convert")}
      </DropdownMenuSubTrigger>
      <DropdownMenuPortal>
        <DropdownMenuSubContent
          className="note-block-surface"
          sideOffset={6}
          collisionPadding={8}
        >
          <Choices block={block} choose={choose} add={add} />
        </DropdownMenuSubContent>
      </DropdownMenuPortal>
    </DropdownMenuSub>
  )
}

function IndentItems({ editor, block }: { editor: Editor; block: Block }) {
  const { t } = useTranslation()
  return (
    <>
      <DropdownMenuItem
        disabled={indentOf(block.node) >= maxIndent}
        onSelect={() => editBlock(editor, block, "more")}
      >
        <IndentIncrease />
        {t("note.blockMenu.more")}
      </DropdownMenuItem>
      <DropdownMenuItem
        disabled={!indentOf(block.node)}
        onSelect={() => editBlock(editor, block, "less")}
      >
        <IndentDecrease />
        {t("note.blockMenu.less")}
      </DropdownMenuItem>
    </>
  )
}

type MenuState = {
  block: Block
  add: boolean
  left: number
  top: number
  compact: boolean
  panel?: Panel
}

export function NoteBlockMenu({
  editor,
  external,
  ref,
}: {
  editor: Editor
  external: (action: "image" | "link") => void
  ref: Ref<() => void>
}) {
  const { t } = useTranslation()
  const hover = useRef<Block | null>(null)
  const origin = useRef<HTMLDivElement>(null)
  const [menu, setMenu] = useState<MenuState | null>(null)
  const open = useCallback(
    (block: Block | null, add = false) => {
      if (
        !block ||
        !valid(editor, block) ||
        !origin.current ||
        editor.view.composing
      )
        return
      const dom = editor.view.nodeDOM(block.pos)
      if (!(dom instanceof HTMLElement)) return
      const rect = dom.getBoundingClientRect()
      const base = origin.current.getBoundingClientRect()
      markBlock(editor, block.pos, true)
      setMenu({
        block,
        add,
        compact: window.innerWidth < 600,
        left: rect.left - base.left - (add ? 49 : 25),
        top: rect.top - base.top,
      })
    },
    [editor],
  )
  useImperativeHandle(ref, () => () => open(currentBlock(editor)), [
    open,
    editor,
  ])
  useEffect(() => {
    const root = editor.view.dom
    const key = (e: KeyboardEvent) => {
      if (e.shiftKey && e.key === "F10" && !e.isComposing) {
        e.preventDefault()
        open(currentBlock(editor))
      }
    }
    root.addEventListener("keydown", key)
    return () => root.removeEventListener("keydown", key)
  }, [editor, open])
  function close() {
    setMenu(null)
    markBlock(editor, null)
    editor.commands.setMeta("hideDragHandle", true)
  }
  const show = menu?.compact
    ? (panel?: Panel) => setMenu({ ...menu, panel })
    : undefined
  const block = menu?.block
  const choose = (item: Item, add: boolean) => {
    if (block) runBlockCommand(editor, block, item, add, external)
  }
  return (
    <>
      <DragHandle
        editor={editor}
        className="note-grip"
        computePositionConfig={position}
        onNodeChange={({ node, pos }) => {
          hover.current = node && pos >= 0 ? { pos, node } : null
        }}
        onElementDragStart={() => markBlock(editor, hover.current?.pos ?? null)}
        onElementDragEnd={() => {
          markBlock(editor, null)
          editor.commands.setMeta("hideDragHandle", true)
        }}
      >
        <button
          type="button"
          title={t("note.blockMenu.add")}
          aria-label={t("note.blockMenu.add")}
          aria-haspopup="menu"
          aria-expanded={!!menu?.add}
          onClick={() => open(hover.current, true)}
        >
          <Plus />
        </button>
        <button
          type="button"
          title={t("note.blockMenu.handle")}
          aria-label={t("note.blockMenu.menu")}
          aria-haspopup="menu"
          aria-expanded={!!menu && !menu.add}
          onClick={() => open(hover.current)}
        >
          <GripVertical />
        </button>
      </DragHandle>
      {/* Use a separate anchor so pressing the grip can start a native drag before click. */}
      <div ref={origin} className="relative h-0">
        <DropdownMenu
          modal={false}
          open={!!menu}
          onOpenChange={(value) => {
            if (!value) close()
          }}
        >
          <DropdownMenuTrigger
            aria-hidden
            tabIndex={-1}
            className="pointer-events-none absolute h-7 w-px opacity-0"
            style={{ left: menu?.left, top: menu?.top }}
          />
          {menu && block && (
            <DropdownMenuContent
              align="start"
              collisionPadding={8}
              className="note-block-surface"
              aria-label={t(
                menu.add ? "note.blockMenu.add" : "note.blockMenu.menu",
              )}
              onCloseAutoFocus={(e) => e.preventDefault()}
              onEscapeKeyDown={() => editor.commands.focus()}
            >
              {menu.panel ? (
                <>
                  <DropdownMenuItem
                    onSelect={(event) => {
                      event.preventDefault()
                      show?.()
                    }}
                  >
                    <ChevronLeft />
                    {t(`note.blockMenu.${menu.panel}`)}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  {menu.panel === "indent" ? (
                    <IndentItems editor={editor} block={block} />
                  ) : (
                    <Choices
                      block={block}
                      choose={choose}
                      add={menu.panel === "add"}
                    />
                  )}
                </>
              ) : menu.add ? (
                <Choices block={block} choose={choose} add />
              ) : (
                <>
                  {textBlocks(block.node).length > 0 && (
                    <>
                      <ChoiceSubmenu
                        show={show}
                        block={block}
                        choose={choose}
                        add={false}
                      />
                      <DropdownMenuSeparator />
                    </>
                  )}
                  <DropdownMenuItem
                    onSelect={() => void copyBlock(editor, block, false)}
                  >
                    <ClipboardCopy />
                    {t("note.blockMenu.copy")}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() => void copyBlock(editor, block, true)}
                  >
                    <Scissors />
                    {t("note.blockMenu.cut")}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() => editBlock(editor, block, "duplicate")}
                  >
                    <Copy />
                    {t("note.blockMenu.duplicate")}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    variant="destructive"
                    onSelect={() => editBlock(editor, block, "remove")}
                  >
                    <Trash2 />
                    {t("note.blockMenu.remove")}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  {show ? (
                    <PanelButton panel="indent" show={show} />
                  ) : (
                    <DropdownMenuSub>
                      <DropdownMenuSubTrigger>
                        <IndentIncrease />
                        {t("note.blockMenu.indent")}
                      </DropdownMenuSubTrigger>
                      <DropdownMenuPortal>
                        <DropdownMenuSubContent
                          className="note-block-surface"
                          sideOffset={6}
                          collisionPadding={8}
                        >
                          <IndentItems editor={editor} block={block} />
                        </DropdownMenuSubContent>
                      </DropdownMenuPortal>
                    </DropdownMenuSub>
                  )}
                  <DropdownMenuItem
                    disabled={block.pos === 0}
                    onSelect={() => editBlock(editor, block, "up")}
                  >
                    <ArrowUp />
                    {t("note.blockMenu.up")}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={
                      block.pos + block.node.nodeSize ===
                      editor.state.doc.content.size
                    }
                    onSelect={() => editBlock(editor, block, "down")}
                  >
                    <ArrowDown />
                    {t("note.blockMenu.down")}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <ChoiceSubmenu
                    show={show}
                    block={block}
                    choose={choose}
                    add
                  />
                </>
              )}
            </DropdownMenuContent>
          )}
        </DropdownMenu>
      </div>
    </>
  )
}
