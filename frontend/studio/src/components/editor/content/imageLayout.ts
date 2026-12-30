import { closeHistory } from "@tiptap/pm/history"
import { Fragment } from "@tiptap/pm/model"
import { NodeSelection } from "@tiptap/pm/state"
import type { Editor } from "@tiptap/react"

// Replace the whole text block in one step. Letting the editor fit an
// incompatible slice can silently drop the image or its surrounding text.
export function toggleImageLayout(editor: Editor, pos: number) {
  const { doc, schema, tr } = editor.state
  const at = doc.resolve(pos)
  const image = at.nodeAfter
  if (!image || !editor.isEditable) return false
  let target: number
  if (image.type === schema.nodes.image) {
    const inline = schema.nodes.inlineImage.create(image.attrs)
    const previous = at.nodeBefore
    const next = doc.resolve(pos + image.nodeSize).nodeAfter
    const prepend =
      next?.type === schema.nodes.paragraph &&
      next.firstChild?.type === schema.nodes.inlineImage
    if (
      prepend &&
      previous?.type === schema.nodes.paragraph &&
      previous.lastChild?.type === schema.nodes.inlineImage &&
      previous.sameMarkup(next)
    ) {
      const combined = previous.content
        .append(Fragment.from(inline))
        .append(next.content)
      tr.replaceWith(
        pos - previous.nodeSize,
        pos + image.nodeSize + next.nodeSize,
        previous.copy(combined),
      )
      target = pos - 1
    } else if (prepend) {
      target = pos + 1
      tr.delete(pos, pos + image.nodeSize).insert(target, inline)
    } else if (previous?.type === schema.nodes.paragraph) {
      target = pos - 1
      tr.delete(pos, pos + image.nodeSize).insert(target, inline)
    } else {
      const paragraph = schema.nodes.paragraph.create(
        { indent: image.attrs.indent },
        inline,
      )
      if (!at.parent.canReplaceWith(at.index(), at.index() + 1, paragraph.type))
        return false
      tr.replaceWith(pos, pos + image.nodeSize, paragraph)
      target = pos + 1
    }
  } else if (image.type === schema.nodes.inlineImage) {
    const parent = at.parent
    const container = at.node(-1)
    const index = at.index(-1)
    const before = parent.cut(0, at.parentOffset)
    const after = parent.cut(at.parentOffset + image.nodeSize)
    const block = schema.nodes.image.create({
      ...image.attrs,
      indent: parent.attrs.indent,
    })
    const parts = after.content.size ? [block, after] : [block]
    // Lists may require an initial paragraph even when it is empty.
    if (
      before.content.size ||
      !container.canReplace(index, index + 1, Fragment.fromArray(parts))
    ) {
      parts.unshift(before)
    }
    const replacement = Fragment.fromArray(parts)
    if (!container.canReplace(index, index + 1, replacement)) return false
    tr.replaceWith(at.before(), at.after(), replacement)
    target = at.before() + (parts[0] === before ? before.nodeSize : 0)
  } else return false
  tr.setSelection(NodeSelection.create(tr.doc, target))
  editor.view.dispatch(closeHistory(tr).scrollIntoView())
  return true
}
