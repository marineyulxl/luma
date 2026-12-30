import { CodeBlock } from "@tiptap/extension-code-block"
import { Fragment, type Node as PMNode, Slice } from "@tiptap/pm/model"
import { Plugin } from "@tiptap/pm/state"
import { Decoration, DecorationSet } from "@tiptap/pm/view"
import { type Attributes, ReactRenderer } from "@tiptap/react"
import { htmlCodeLanguage } from "./clipboardCode"
import { type CodeSettings, NoteCodeBar } from "./NoteCodeBar"
import { findLanguage } from "./noteCodeLanguages"
import { observeCodeBlock } from "./noteCodeViewport"

function lineMarker() {
  const marker = document.createElement("span")
  marker.className = "code-line-number"
  marker.setAttribute("aria-hidden", "true")
  return marker
}

// Native editing stays in ProseMirror. Only paint tokens on visible blocks.
type Paint = WeakMap<PMNode, (pos: number) => Decoration[]>
export const NativeCodeBlock = CodeBlock.extend({
  addAttributes() {
    const attrs: Attributes = this.parent?.() ?? {}
    return {
      ...attrs,
      language: { ...attrs.language, parseHTML: htmlCodeLanguage },
    }
  },
  addStorage() {
    return { paint: new WeakMap() }
  },
  addProseMirrorPlugins() {
    const paint: Paint = this.storage.paint
    return [
      ...(this.parent?.() ?? []),
      new Plugin({
        props: {
          decorations(state) {
            const marks: Decoration[] = []
            state.doc.descendants((block, pos) => {
              const read = paint.get(block)
              if (read) marks.push(...read(pos))
              return !block.isTextblock
            })
            return DecorationSet.create(state.doc, marks)
          },
        },
      }),
    ]
  },
  addNodeView() {
    const paint: Paint = this.storage.paint
    return ({ editor, view, node: initial, getPos }) => {
      let node = initial
      let bar: ReactRenderer | undefined
      let settings: CodeSettings | undefined
      let revision = 0
      let destroyed = false
      const dom = document.createElement("div")
      dom.className =
        "note-code native-code my-3.5 overflow-hidden rounded-xl border bg-background text-foreground"
      const host = document.createElement("pre")
      host.className = "note-code-host note-code-preview"
      const contentDOM = document.createElement("code")
      host.append(contentDOM)
      dom.append(host)
      function refresh() {
        if (!destroyed && !view.isDestroyed)
          view.dispatch(view.state.tr.setMeta("addToHistory", false))
      }
      async function highlight() {
        const version = ++revision
        const current = node
        const config = settings
        if (!config || !bar) return
        const tag = current.attrs.language || ""
        const language = findLanguage(tag)
        const text = current.textContent
        const ranges: [number, number, string][] = []
        if (language && text) {
          try {
            const { highlightRanges } = await import("./highlightPreview")
            await highlightRanges(language, tag, text, config, ranges)
          } catch (error) {
            console.warn("Highlight unavailable", error)
          }
        }
        if (destroyed || version !== revision) return
        const starts = [0]
        if (config.lines)
          for (let i = 0; i < text.length; i++)
            if (text[i] === "\n") starts.push(i + 1)
        paint.set(current, (pos) => {
          const base = pos + 1
          const marks = ranges.map(([from, to, cls]) =>
            Decoration.inline(base + from, base + to, { class: cls }),
          )
          if (config.lines)
            for (const offset of starts)
              marks.push(
                Decoration.widget(base + offset, lineMarker, {
                  side: -1,
                  key: "line",
                }),
              )
          return marks
        })
        queueMicrotask(() => {
          if (version === revision) refresh()
        })
      }
      function focusCode() {
        const pos = getPos()
        if (pos == null || destroyed || dom.classList.contains("is-collapsed"))
          return false
        const { from, to } = view.state.selection
        if (from <= pos || to >= pos + node.nodeSize)
          editor.commands.setTextSelection(pos + 1)
        view.focus()
        return true
      }
      const unobserve = observeCodeBlock(dom, (visible) => {
        if (!visible) {
          if (
            dom.matches(
              ".is-fullscreen, :focus-within, :has([data-state=open])",
            )
          )
            return
          revision++
          bar?.destroy()
          bar = undefined
          if (paint.delete(node)) refresh()
          return
        }
        if (bar) return
        bar = new ReactRenderer(NoteCodeBar, {
          editor,
          className:
            "note-code-bar flex items-center gap-0.5 border-b px-2 py-1.5 text-muted-foreground",
          props: {
            block: dom,
            language: node.attrs.language || "",
            collapsed: dom.classList.contains("is-collapsed"),
            initialSettings: settings,
            read: () => {
              const { dom } = view.serializeForClipboard(
                new Slice(Fragment.from(node), 0, 0),
              )
              return { text: node.textContent, html: dom.innerHTML }
            },
            focusCode,
            setCollapsed: (collapsed: boolean) => {
              dom.classList.toggle("is-collapsed", collapsed)
              bar?.updateProps({ collapsed })
            },
            changeLanguage: (value: string) => {
              const pos = getPos()
              if (pos != null && editor.isEditable)
                view.dispatch(
                  view.state.tr.setNodeAttribute(
                    pos,
                    "language",
                    value || null,
                  ),
                )
            },
            configure: (value: CodeSettings) => {
              settings = value
              host.classList.toggle("is-wrapped", value.wrap)
              host.classList.toggle("has-lines", value.lines)
              void highlight()
            },
          },
        })
        bar.element.contentEditable = "false"
        dom.prepend(bar.element)
        void highlight()
      })
      return {
        dom,
        contentDOM,
        update(next: PMNode) {
          if (next.type !== node.type) return false
          if (node !== next) {
            const changed = next.attrs.language !== node.attrs.language
            paint.delete(node)
            node = next
            if (changed)
              bar?.updateProps({ language: next.attrs.language || "" })
            void highlight()
          }
          return true
        },
        stopEvent: (event) =>
          bar?.element.contains(event.target as Node) ?? false,
        ignoreMutation: (mutation) =>
          mutation.type !== "selection" &&
          !contentDOM.contains(mutation.target),
        destroy() {
          destroyed = true
          unobserve()
          paint.delete(node)
          bar?.destroy()
        },
      }
    }
  },
})
