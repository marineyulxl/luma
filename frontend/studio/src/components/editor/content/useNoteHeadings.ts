import { type Editor, useEditorState } from "@tiptap/react"
import { useMemo } from "react"

function indexHeadings(doc: Editor["state"]["doc"], visibleOnly: boolean) {
  const headings: { index: number; level: number; text: string }[] = []
  const positions: number[] = []
  doc.descendants((node, pos) => {
    if (visibleOnly && node.type.name === "details" && !node.attrs.open)
      return false
    if (node.type.name === "heading" && node.textContent.trim()) {
      headings.push({
        index: headings.length,
        level: Number(node.attrs.level),
        text: node.textContent,
      })
      positions.push(pos)
    }
    return !node.isTextblock
  })
  return { headings, positions }
}

export function useNoteHeadings(editor: Editor, visibleOnly = false) {
  // Subscribe only to labels and levels. Resolve offsets against the latest
  // immutable document, even if ordinary typing didn't re-render the menu.
  const read = useMemo(() => {
    let doc = editor.state.doc
    let index = indexHeadings(doc, visibleOnly)
    return () => {
      if (doc !== editor.state.doc) {
        doc = editor.state.doc
        index = indexHeadings(doc, visibleOnly)
      }
      return index
    }
  }, [editor, visibleOnly])
  const headings = useEditorState({ editor, selector: () => read().headings })
  return { headings, read }
}
