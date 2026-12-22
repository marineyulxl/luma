import type { ChainedCommands } from "@tiptap/react"
import type { ParseKeys } from "i18next"
import {
  Code2,
  Heading1,
  Heading2,
  Heading3,
  Heading4,
  Heading5,
  Heading6,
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
export const noteTableOptions = { rows: 3, cols: 2, withHeaderRow: true }

export const commands = [
  {
    id: "paragraph",
    group: "basic",
    key: "note.slash.paragraph",
    search: "text paragraph",
    icon: Pilcrow,
    run: (chain) => chain.setParagraph(),
  },
  {
    id: "h1",
    group: "basic",
    key: "note.format.heading1",
    search: "h1 heading 标题",
    icon: Heading1,
    hint: "#",
    run: (chain) => chain.setHeading({ level: 1 }),
  },
  {
    id: "h2",
    group: "basic",
    key: "note.format.heading2",
    search: "h2 heading 标题",
    icon: Heading2,
    hint: "##",
    run: (chain) => chain.setHeading({ level: 2 }),
  },
  {
    id: "h3",
    group: "basic",
    key: "note.format.heading3",
    search: "h3 heading 标题",
    icon: Heading3,
    hint: "###",
    run: (chain) => chain.setHeading({ level: 3 }),
  },
  {
    id: "h4",
    group: "basic",
    key: "note.format.heading4",
    search: "h4 heading 标题",
    icon: Heading4,
    hint: "####",
    run: (chain) => chain.setHeading({ level: 4 }),
  },
  {
    id: "h5",
    group: "basic",
    key: "note.format.heading5",
    search: "h5 heading 标题",
    icon: Heading5,
    hint: "#####",
    run: (chain) => chain.setHeading({ level: 5 }),
  },
  {
    id: "h6",
    group: "basic",
    key: "note.format.heading6",
    search: "h6 heading 标题",
    icon: Heading6,
    hint: "######",
    run: (chain) => chain.setHeading({ level: 6 }),
  },
  {
    id: "bulletList",
    group: "basic",
    key: "note.format.bullets",
    search: "bullet list 列表",
    icon: List,
    hint: "-",
    run: (chain) => chain.toggleBulletList(),
  },
  {
    id: "orderedList",
    group: "basic",
    key: "note.format.numbers",
    search: "number ordered list 列表",
    icon: ListOrdered,
    hint: "1.",
    run: (chain) => chain.toggleOrderedList(),
  },
  {
    id: "taskList",
    group: "basic",
    key: "note.blocks.task",
    search: "todo task check 待办",
    icon: ListTodo,
    run: (chain) => chain.toggleTaskList(),
  },
  {
    id: "details",
    group: "basic",
    key: "note.blocks.fold",
    search: "toggle details 折叠",
    icon: PanelTop,
    run: (chain) => chain.setDetails(),
  },
  {
    id: "blockquote",
    group: "basic",
    key: "note.format.quote",
    search: "quote blockquote 引用",
    icon: Quote,
    hint: ">",
    run: (chain) => chain.toggleBlockquote(),
  },
  {
    id: "callout",
    group: "basic",
    key: "note.blocks.callout",
    search: "callout hint 提示",
    icon: Info,
    run: (chain) => chain.wrapIn("callout"),
  },
  {
    id: "horizontalRule",
    group: "basic",
    key: "note.format.divider",
    search: "divider line 分隔",
    icon: Minus,
    hint: "---",
    run: (chain) => chain.setHorizontalRule(),
  },
  {
    id: "table",
    group: "basic",
    key: "note.table.insert",
    search: "table grid 表格",
    icon: Table2,
    run: (chain) => chain.insertTable(noteTableOptions),
  },
  {
    id: "image",
    group: "media",
    key: "note.blocks.image",
    search: "image photo 图片 截图",
    icon: ImagePlus,
    action: "image",
  },
  {
    id: "codeBlock",
    group: "advanced",
    key: "note.format.codeBlock",
    search: "code 代码",
    icon: Code2,
    hint: "```",
    run: (chain) => chain.toggleCodeBlock(),
  },
  {
    id: "noteToc",
    group: "advanced",
    key: "note.blocks.outline",
    search: "toc outline contents 目录",
    icon: ListTree,
    run: (chain) => chain.insertContent({ type: "noteToc" }),
  },
  {
    id: "link",
    group: "advanced",
    key: "note.blocks.link",
    search: "link note 链接 关联",
    icon: Link2,
    action: "link",
  },
] as const satisfies ({
  id: string
  key: ParseKeys
  group: "basic" | "media" | "advanced"
  search: string
  icon: LucideIcon
  hint?: string
} & (
  | { run: (chain: ChainedCommands) => ChainedCommands }
  | { action: "image" | "link" }
))[]

export type Item = (typeof commands)[number]

export const headingCommands = commands.filter(
  (item) => item.id === "paragraph" || /^h[1-6]$/.test(item.id),
)
export const listCommands = commands.filter(
  (item) =>
    item.id === "bulletList" ||
    item.id === "orderedList" ||
    item.id === "taskList",
)
export function blockCommand(id: Item["id"]) {
  const command = commands.find((item) => item.id === id)
  if (!command || !("run" in command))
    throw new Error(`Missing block command: ${id}`)
  return command
}
