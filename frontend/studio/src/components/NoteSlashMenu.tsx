import { shift } from "@floating-ui/dom"
import * as ScrollArea from "@radix-ui/react-scroll-area"
import { PluginKey } from "@tiptap/pm/state"
import { type ChainedCommands, Extension, ReactRenderer } from "@tiptap/react"
import Suggestion, {
  exitSuggestion,
  type SuggestionProps,
} from "@tiptap/suggestion"
import i18n, { type ParseKeys } from "i18next"
import {
  Code2,
  Heading1,
  Heading2,
  Heading3,
  ImagePlus,
  Info,
  Link2,
  List,
  ListOrdered,
  ListTodo,
  ListTree,
  type LucideIcon,
  Minus,
  PanelTop,
  Pilcrow,
  Quote,
  Table2,
} from "lucide-react"
import { Fragment } from "react"
import "./NoteSlashMenu.css"

export const noteTableOptions = { rows: 3, cols: 2, withHeaderRow: true }

const commands = [
  {
    group: "basic",
    key: "note.slash.paragraph",
    search: "text paragraph",
    icon: Pilcrow,
    run: (chain) => chain.setParagraph(),
  },
  {
    group: "basic",
    key: "note.format.heading1",
    search: "h1 heading 标题",
    icon: Heading1,
    hint: "#",
    run: (chain) => chain.setHeading({ level: 1 }),
  },
  {
    group: "basic",
    key: "note.format.heading2",
    search: "h2 heading 标题",
    icon: Heading2,
    hint: "##",
    run: (chain) => chain.setHeading({ level: 2 }),
  },
  {
    group: "basic",
    key: "note.format.heading3",
    search: "h3 heading 标题",
    icon: Heading3,
    hint: "###",
    run: (chain) => chain.setHeading({ level: 3 }),
  },
  {
    group: "basic",
    key: "note.format.bullets",
    search: "bullet list 列表",
    icon: List,
    hint: "-",
    run: (chain) => chain.toggleBulletList(),
  },
  {
    group: "basic",
    key: "note.format.numbers",
    search: "number ordered list 列表",
    icon: ListOrdered,
    hint: "1.",
    run: (chain) => chain.toggleOrderedList(),
  },
  {
    group: "basic",
    key: "note.blocks.task",
    search: "todo task check 待办",
    icon: ListTodo,
    run: (chain) => chain.toggleTaskList(),
  },
  {
    group: "basic",
    key: "note.blocks.fold",
    search: "toggle details 折叠",
    icon: PanelTop,
    run: (chain) => chain.setDetails(),
  },
  {
    group: "basic",
    key: "note.format.quote",
    search: "quote blockquote 引用",
    icon: Quote,
    hint: ">",
    run: (chain) => chain.toggleBlockquote(),
  },
  {
    group: "basic",
    key: "note.blocks.callout",
    search: "callout hint 提示",
    icon: Info,
    run: (chain) => chain.wrapIn("callout"),
  },
  {
    group: "basic",
    key: "note.format.divider",
    search: "divider line 分隔",
    icon: Minus,
    hint: "---",
    run: (chain) => chain.setHorizontalRule(),
  },
  {
    group: "basic",
    key: "note.table.insert",
    search: "table grid 表格",
    icon: Table2,
    run: (chain) => chain.insertTable(noteTableOptions),
  },
  {
    group: "media",
    key: "note.blocks.image",
    search: "image photo 图片 截图",
    icon: ImagePlus,
    action: "image",
  },
  {
    group: "advanced",
    key: "note.format.codeBlock",
    search: "code 代码",
    icon: Code2,
    hint: "```",
    run: (chain) => chain.toggleCodeBlock(),
  },
  {
    group: "advanced",
    key: "note.blocks.outline",
    search: "toc outline contents 目录",
    icon: ListTree,
    run: (chain) => chain.insertContent({ type: "noteToc" }),
  },
  {
    group: "advanced",
    key: "note.blocks.link",
    search: "link note 链接 关联",
    icon: Link2,
    action: "link",
  },
] satisfies ({
  key: ParseKeys
  group: "basic" | "media" | "advanced"
  search: string
  icon: LucideIcon
  hint?: string
} & (
  | { run: (chain: ChainedCommands) => ChainedCommands }
  | { action: "image" | "link" }
))[]

type Item = (typeof commands)[number]
type MenuProps = SuggestionProps<Item, Item> & {
  selected: number
  select: (index: number) => void
  dismiss: () => void
}

function SlashMenu({ items, command, selected, select, dismiss }: MenuProps) {
  return (
    <fieldset
      className="note-slash-surface relative z-50 min-w-0 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-border/70 text-popover-foreground"
      aria-label={i18n.t("note.slash.label")}
    >
      {items.length === 0 && (
        <p role="status" className="px-2 py-1.5 text-sm text-muted-foreground">
          {i18n.t("note.slash.empty")}
        </p>
      )}
      <ScrollArea.Root type="auto">
        <ScrollArea.Viewport
          className="max-h-[min(16rem,50dvh)] overscroll-contain"
          disableImplicitContentElement
        >
          <ScrollArea.Content asChild style={{ display: "block" }}>
            <ul className="p-1.5 pe-4">
              {items.map((item, index) => (
                <Fragment key={item.key}>
                  {item.group !== items[index - 1]?.group && (
                    <li className="px-2 pt-2 pb-1 text-xs font-medium text-muted-foreground">
                      {i18n.t(`note.slash.groups.${item.group}`)}
                    </li>
                  )}
                  <li>
                    <button
                      type="button"
                      className="flex min-h-9 w-full items-center gap-2.5 rounded-lg px-2 text-start text-sm focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring data-[active=true]:bg-foreground/10 data-[active=true]:font-medium"
                      data-active={index === selected}
                      ref={(button) => {
                        if (index === selected)
                          button?.scrollIntoView({ block: "nearest" })
                      }}
                      onMouseDown={(event) => event.preventDefault()}
                      onMouseMove={() => {
                        if (index !== selected) select(index)
                      }}
                      onClick={() => command(item)}
                    >
                      <item.icon
                        aria-hidden
                        className="size-4 shrink-0 text-muted-foreground"
                      />
                      <span className="min-w-0 flex-1 truncate">
                        {i18n.t(item.key)}
                      </span>
                      {item.hint && (
                        <kbd
                          aria-hidden
                          className="shrink-0 font-mono text-xs text-muted-foreground"
                        >
                          {item.hint}
                        </kbd>
                      )}
                    </button>
                  </li>
                </Fragment>
              ))}
            </ul>
          </ScrollArea.Content>
        </ScrollArea.Viewport>
        <ScrollArea.Scrollbar
          orientation="vertical"
          data-slot="slash-scrollbar"
          aria-hidden="true"
          className="group/slash-scrollbar flex w-4 touch-none select-none justify-center py-1.5"
          onMouseDown={(event) => event.preventDefault()}
        >
          <ScrollArea.Thumb
            className="rounded-full bg-muted-foreground/70 group-hover/slash-scrollbar:bg-muted-foreground group-active/slash-scrollbar:bg-popover-foreground forced-colors:bg-[CanvasText]"
            style={{ width: "0.375rem" }}
          />
        </ScrollArea.Scrollbar>
      </ScrollArea.Root>
      <div className="border-t border-border/55 px-1.5 py-1">
        <button
          type="button"
          className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-start text-xs text-muted-foreground hover:bg-accent hover:text-popover-foreground"
          onMouseDown={(event) => event.preventDefault()}
          onClick={dismiss}
        >
          {i18n.t("note.slash.close")}
          <kbd className="font-mono">Esc</kbd>
        </button>
      </div>
    </fieldset>
  )
}

const slashKey = new PluginKey("noteSlash")

export const NoteSlashMenu = Extension.create<{
  onAction: (action: "image" | "link") => void
}>({
  addOptions: () => ({ onAction: () => {} }),
  name: "noteSlashMenu",
  addProseMirrorPlugins() {
    return [
      Suggestion<Item, Item>({
        editor: this.editor,
        pluginKey: slashKey,
        char: "/",
        floatingUi: { middleware: [shift({ padding: 16 })] },
        startOfLine: true,
        allow: ({ editor, state, range }) => {
          const start = state.doc.resolve(range.from)
          return (
            editor.isEditable &&
            start.parent.type.name === "paragraph" &&
            start.parentOffset === 0 &&
            !editor.isActive("table")
          )
        },
        items: ({ query }) => {
          const term = query.toLowerCase()
          return commands.filter(({ key, search }) =>
            `${i18n.t(key)} ${search}`.toLowerCase().includes(term),
          )
        },
        command: ({ editor, range, props }) => {
          if (props.action) {
            editor.commands.deleteRange(range)
            this.options.onAction(props.action)
            return
          }
          props.run(editor.chain().focus().deleteRange(range)).run()
        },
        render: () => {
          let renderer: ReactRenderer<unknown, MenuProps> | undefined
          let unmount: (() => void) | undefined
          let current: SuggestionProps<Item, Item> | undefined
          let selected = 0

          return {
            onStart(props) {
              current = props
              selected = 0
              renderer = new ReactRenderer(SlashMenu, {
                editor: props.editor,
                props: {
                  ...props,
                  selected,
                  select: (index: number) => {
                    selected = index
                    renderer?.updateProps({ selected })
                  },
                  dismiss: () => exitSuggestion(props.editor.view, slashKey),
                },
              })
              unmount = props.mount(renderer.element)
            },
            onUpdate(props) {
              current = props
              selected = 0
              renderer?.updateProps({ ...props, selected })
            },
            onKeyDown({ event, view }) {
              if (event.isComposing) return false
              if (event.key === "Escape") {
                exitSuggestion(view, slashKey)
                return true
              }
              if (!current?.items.length) return false
              const itemCount = current.items.length
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                selected =
                  (selected +
                    (event.key === "ArrowDown" ? 1 : -1) +
                    itemCount) %
                  itemCount
                renderer?.updateProps({ selected })
                return true
              }
              if (event.key === "Enter") {
                const item = current.items[selected]
                if (!item) return false
                current.command(item)
                return true
              }
              return false
            },
            onExit() {
              unmount?.()
              renderer?.destroy()
              unmount = undefined
              renderer = undefined
              current = undefined
            },
          }
        },
      }),
    ]
  },
})
