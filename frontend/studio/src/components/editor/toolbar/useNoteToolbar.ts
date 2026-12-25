import {
  autoUpdate,
  computePosition,
  flip,
  hide,
  offset,
  shift,
} from "@floating-ui/dom"
import { TextSelection } from "@tiptap/pm/state"
import { type Editor, posToDOMRect, useEditorState } from "@tiptap/react"
import { useEffect, useLayoutEffect, useRef, useState } from "react"

export function useNoteToolbar(editor: Editor) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [dismissed, setDismissed] = useState(false)
  const bubble = useRef<HTMLDivElement>(null)
  const selectionState = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const { selection, doc } = e.state
      const { from, to } = selection
      const text =
        selection instanceof TextSelection &&
        !selection.empty &&
        !e.isActive("codeBlock") &&
        doc.textBetween(from, to).trim().length > 0
      const mode = text ? "text" : e.isActive("table") ? "table" : null
      if (!mode) return null
      return {
        from,
        to,
        focused: e.isFocused,
        mode,
      }
    },
  })
  const { mode, from, to, focused } = selectionState ?? {}
  // Radix moves focus to a portal while a dropdown is open.
  const visible = !!mode && (focused || menuOpen) && !dismissed
  useEffect(() => {
    const reset = () => setDismissed(false)
    editor.on("selectionUpdate", reset)
    editor.on("blur", reset)
    return () => {
      editor.off("selectionUpdate", reset)
      editor.off("blur", reset)
    }
  }, [editor])
  useEffect(() => {
    if (!visible || menuOpen) return
    const root = editor.view.dom
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.isComposing) {
        event.stopPropagation()
        setDismissed(true)
      }
    }
    root.addEventListener("keydown", dismiss)
    return () => root.removeEventListener("keydown", dismiss)
  }, [editor, visible, menuOpen])
  useLayoutEffect(() => {
    const element = bubble.current
    if (!visible || !element || from === undefined || to === undefined) return
    const reference = {
      contextElement: editor.view.dom,
      getBoundingClientRect: () => posToDOMRect(editor.view, from, to),
    }
    let disposed = false
    const stop = autoUpdate(reference, element, () => {
      // Keep the editable title clickable when selecting the first lines.
      const above =
        reference.getBoundingClientRect().top -
        editor.view.dom.getBoundingClientRect().top
      void computePosition(reference, element, {
        strategy: "fixed",
        placement:
          mode === "text" && above < element.offsetHeight + 8
            ? "bottom"
            : "top",
        middleware: [
          offset(8),
          flip({ padding: 8 }),
          shift({ padding: 8 }),
          hide(),
        ],
      }).then(({ x, y, middlewareData }) => {
        if (disposed) return
        Object.assign(element.style, {
          left: `${x}px`,
          top: `${y}px`,
          visibility: middlewareData.hide?.referenceHidden
            ? "hidden"
            : "visible",
        })
      })
    })
    return () => {
      disposed = true
      stop()
    }
  }, [editor, visible, from, to, mode])
  return { bubble, mode: visible ? mode : null, setMenuOpen }
}
