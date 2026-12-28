import { closeHistory } from "@tiptap/pm/history"
import { Fragment, type Node as PMNode, Slice } from "@tiptap/pm/model"
import { Plugin, PluginKey, Selection } from "@tiptap/pm/state"
import { Decoration, DecorationSet } from "@tiptap/pm/view"
import { type Editor, Extension } from "@tiptap/react"
import i18n from "i18next"
import { toast } from "sonner"
import type { Item } from "../noteCommands"

export type Block = { pos: number; node: PMNode }
export const maxIndent = 6
export const longNoteBlocks = 200
const activeBlock = new PluginKey<DecorationSet>("noteBlock")
const indentTypes = [
  "paragraph",
  "heading",
  "bulletList",
  "orderedList",
  "taskList",
  "blockquote",
  "callout",
  "codeBlock",
  "details",
  "image",
  "table",
  "noteToc",
  "horizontalRule",
]
export function indentOf(node: PMNode) {
  const n = Number(node.attrs.indent)
  return Number.isInteger(n) ? Math.min(maxIndent, Math.max(0, n)) : 0
}

function blockDecorations(doc: PMNode, pos?: number | null) {
  const marks: Decoration[] = []
  doc.forEach((node, offset) => {
    const indent = indentOf(node)
    // Only defer plain, short lines on wide paper. Estimating wrapped text
    // as one line shifts selection and outline targets when scrolling.
    const singleLine =
      doc.childCount >= longNoteBlocks &&
      !indent &&
      (node.type.name === "paragraph" || node.type.name === "heading") &&
      node.childCount === 1 &&
      node.firstChild?.isText &&
      !node.firstChild.marks.length &&
      node.content.size <= (node.type.name === "heading" ? 20 : 30) &&
      !/[\r\n\t]/.test(node.firstChild.text ?? "")
    if (!indent && pos !== offset && !singleLine) return
    const attrs: { class?: string; style?: string } = {}
    if (indent)
      attrs.style = `margin-inline-start:min(${indent * 2}em,${indent * 5}%)`
    if (pos === offset) attrs.class = "note-block-active"
    else if (singleLine) attrs.class = "note-short-line"
    marks.push(Decoration.node(offset, offset + node.nodeSize, attrs))
  })
  return DecorationSet.create(doc, marks)
}

export const NoteBlockStyle = Extension.create({
  name: "noteBlockStyle",
  addGlobalAttributes() {
    return [
      {
        types: indentTypes,
        attributes: {
          indent: {
            default: 0,
            parseHTML: (element) => Number(element.dataset.indent) || 0,
            renderHTML: (attrs) =>
              attrs.indent ? { "data-indent": attrs.indent } : {},
          },
        },
      },
    ]
  },
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: activeBlock,
        state: {
          init: (_, state) => blockDecorations(state.doc),
          apply(tr, prev: DecorationSet) {
            const pos = tr.getMeta(activeBlock)
            if (!tr.docChanged && pos === undefined) return prev
            return blockDecorations(tr.doc, pos)
          },
        },
        props: {
          decorations: (state) => activeBlock.getState(state),
        },
      }),
    ]
  },
})

export function markBlock(editor: Editor, pos: number | null, lock = false) {
  if (editor.isDestroyed) return
  editor.view.dispatch(
    editor.state.tr.setMeta(activeBlock, pos).setMeta("lockDragHandle", lock),
  )
}

export function currentBlock(editor: Editor) {
  const { $from } = editor.state.selection
  const pos = $from.depth ? $from.before(1) : $from.pos
  const node = editor.state.doc.nodeAt(pos)
  return node ? { node, pos } : null
}

export function valid(editor: Editor, { pos, node }: Block) {
  return (
    !editor.isDestroyed &&
    editor.isEditable &&
    pos >= 0 &&
    pos < editor.state.doc.content.size &&
    editor.state.doc.nodeAt(pos) === node
  )
}

export function editBlock(
  editor: Editor,
  block: Block,
  action: "duplicate" | "remove" | "more" | "less" | "up" | "down",
) {
  if (!valid(editor, block)) return
  const { pos, node } = block
  const end = pos + node.nodeSize
  const tr = closeHistory(editor.state.tr)
  let focus = pos
  if (action === "remove") tr.delete(pos, end)
  else if (action === "duplicate") {
    tr.insert(end, node.type.create(node.attrs, node.content, node.marks))
    focus = end
  } else if (action === "up" || action === "down") {
    const sibling =
      action === "up"
        ? tr.doc.resolve(pos).nodeBefore
        : tr.doc.resolve(end).nodeAfter
    if (!sibling) return
    focus = pos + (action === "up" ? -1 : 1) * sibling.nodeSize
    tr.delete(pos, end).insert(focus, node)
  } else {
    const indent = indentOf(node) + (action === "more" ? 1 : -1)
    if (indent < 0 || indent > maxIndent) return
    tr.setNodeAttribute(pos, "indent", indent)
  }
  tr.setSelection(
    Selection.near(tr.doc.resolve(Math.min(focus, tr.doc.content.size))),
  )
  editor.view.dispatch(tr.scrollIntoView())
  editor.view.focus()
}

export async function copyBlock(editor: Editor, block: Block, cut: boolean) {
  if (!valid(editor, block)) return
  try {
    const { dom, text } = editor.view.serializeForClipboard(
      new Slice(Fragment.from(block.node), 0, 0),
    )
    await navigator.clipboard.write([
      new ClipboardItem({
        "text/html": new Blob([dom.innerHTML], { type: "text/html" }),
        "text/plain": new Blob([text], { type: "text/plain" }),
      }),
    ])
    // The note may have changed while the browser was asking for clipboard access.
    if (cut && valid(editor, block)) editBlock(editor, block, "remove")
    else toast.success(i18n.t("note.blockMenu.copied"))
  } catch {
    toast.error(i18n.t("note.blockMenu.clipboard"))
  }
}

// Only unwrap simple containers. A table, nested list, or embedded image must
// never silently become plain text when switching formats.
export function textBlocks(node: PMNode): PMNode[] {
  if (node.isTextblock) return [node]
  if (
    ["callout", "blockquote"].includes(node.type.name) &&
    node.children.every((n) => n.isTextblock)
  )
    return node.children.slice()
  if (
    ["bulletList", "orderedList", "taskList"].includes(node.type.name) &&
    node.children.every((n) => n.childCount === 1 && n.firstChild?.isTextblock)
  )
    return node.children.map((n) => n.child(0))
  if (
    node.type.name === "details" &&
    node.child(1).children.every((n) => n.isTextblock)
  ) {
    return [
      node.child(0),
      ...node.child(1).children.filter((n) => n.content.size),
    ]
  }
  return []
}

export function runBlockCommand(
  editor: Editor,
  block: Block,
  item: Item,
  add: boolean,
  external: (action: "link" | "image") => void,
) {
  if (!valid(editor, block)) return
  const { node, pos } = block
  const start = add ? pos + node.nodeSize : pos
  const { paragraph } = editor.schema.nodes
  const text = add ? [paragraph.create()] : textBlocks(node)
  if (!text.length) return
  const paragraphs = text.map((n) => paragraph.create(null, n.content))
  const content = Fragment.fromArray(paragraphs)
  const chain = editor
    .chain()
    .command(({ tr }) => {
      closeHistory(tr).replaceWith(start, pos + node.nodeSize, content)
      return true
    })
    .setTextSelection({ from: start + 1, to: start + content.size - 1 })
  if ("action" in item) {
    chain.run()
    external(item.action)
    return
  }
  if (item.id === "details" && !add) {
    const { details, detailsSummary, detailsContent } = editor.schema.nodes
    const fold = details.create({ open: text.length > 1 }, [
      detailsSummary.create(null, text[0].content),
      detailsContent.create(
        null,
        text.length > 1 ? paragraphs.slice(1) : paragraph.create(),
      ),
    ])
    chain
      .command(({ tr }) => {
        tr.replaceWith(start, start + content.size, fold)
        return true
      })
      .setTextSelection(start + 2)
  } else if (item.id === "codeBlock" && !add) {
    const code = text
      .map((n) => n.textBetween(0, n.content.size, "\n", "\n"))
      .join("\n")
    chain
      .command(({ tr }) => {
        tr.replaceWith(
          start,
          start + content.size,
          editor.schema.nodes.codeBlock.create(
            null,
            code ? editor.schema.text(code) : null,
          ),
        )
        return true
      })
      .setTextSelection(start + 1)
  } else item.run(chain)
  chain
    .command(({ tr }) => {
      if (!add && indentOf(node))
        tr.setNodeAttribute(start, "indent", indentOf(node))
      if (!add) tr.setSelection(Selection.near(tr.doc.resolve(start)))
      return true
    })
    .focus()
    .run()
}
