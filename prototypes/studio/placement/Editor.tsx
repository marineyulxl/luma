import { Node } from "@tiptap/core"
import Placeholder from "@tiptap/extension-placeholder"
import { EditorContent, useEditor } from "@tiptap/react"
import StarterKit from "@tiptap/starter-kit"
import {
  Bold,
  Code,
  Heading2,
  Italic,
  List,
  ListOrdered,
  Pilcrow,
  Quote,
  Redo2,
  Strikethrough,
  Underline,
  Undo2,
} from "lucide-react"
import { useEffect, useRef } from "react"
import type { Page } from "./library"

const scene = Node.create({
  name: "river",
  group: "block",
  atom: true,
  parseHTML: () => [{ tag: "figure[data-river]" }],
  renderHTML: () => [
    "figure",
    { "data-river": "", role: "img", "aria-label": "富春江上的一叶小舟" },
  ],
})

export function Editor({
  page,
  change,
}: {
  page: Page
  change: (patch: Partial<Page>) => void
}) {
  const title = useRef<HTMLTextAreaElement>(null)
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: { openOnClick: false } }),
      scene,
      Placeholder.configure({ placeholder: "写下此刻的想法…" }),
    ],
    content: page.body,
    shouldRerenderOnTransaction: true,
    editorProps: { attributes: { "aria-label": "笔记正文", role: "textbox" } },
    onUpdate: ({ editor }) =>
      change({
        body: editor.getJSON(),
        preview: editor.getText({ blockSeparator: " " }).trim(),
      }),
  })
  useEffect(() => {
    if (!page.updated) title.current?.focus()
  }, [page.updated])
  if (!editor) return null
  const chain = () => editor.chain().focus()
  const tools = [
    { text: "正文", Icon: Pilcrow, run: () => chain().setParagraph().run() },
    {
      text: "小标题",
      Icon: Heading2,
      run: () => chain().toggleHeading({ level: 2 }).run(),
      key: "heading",
    },
    {
      text: "加粗",
      Icon: Bold,
      run: () => chain().toggleBold().run(),
      key: "bold",
      split: true,
    },
    {
      text: "斜体",
      Icon: Italic,
      run: () => chain().toggleItalic().run(),
      key: "italic",
    },
    {
      text: "下划线",
      Icon: Underline,
      run: () => chain().toggleUnderline().run(),
      key: "underline",
    },
    {
      text: "删除线",
      Icon: Strikethrough,
      run: () => chain().toggleStrike().run(),
      key: "strike",
    },
    {
      text: "无序列表",
      Icon: List,
      run: () => chain().toggleBulletList().run(),
      key: "bulletList",
      split: true,
    },
    {
      text: "有序列表",
      Icon: ListOrdered,
      run: () => chain().toggleOrderedList().run(),
      key: "orderedList",
    },
    {
      text: "引用",
      Icon: Quote,
      run: () => chain().toggleBlockquote().run(),
      key: "blockquote",
    },
    {
      text: "行内代码",
      Icon: Code,
      run: () => chain().toggleCode().run(),
      key: "code",
    },
    {
      text: "撤销输入",
      Icon: Undo2,
      run: () => chain().undo().run(),
      split: true,
      disabled: !editor.can().undo(),
    },
    {
      text: "重做",
      Icon: Redo2,
      run: () => chain().redo().run(),
      disabled: !editor.can().redo(),
    },
  ]
  return (
    <>
      <div className="tools">
        {tools.map(({ Icon, text, key, run, split, disabled }) => (
          <button
            key={text}
            type="button"
            aria-label={text}
            title={text}
            disabled={disabled}
            data-split={split}
            aria-pressed={key ? editor.isActive(key) : undefined}
            onMouseDown={(e) => e.preventDefault()}
            onClick={run}
          >
            <Icon />
          </button>
        ))}
      </div>
      <article>
        <textarea
          ref={title}
          aria-label="笔记标题"
          rows={1}
          placeholder="无标题"
          value={page.title}
          onChange={(e) =>
            change({ title: e.target.value.replace(/\n/g, " ") })
          }
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault()
              editor.commands.focus("start")
            }
          }}
        />
        <EditorContent editor={editor} />
      </article>
    </>
  )
}
