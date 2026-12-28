import { CodeBlock } from "@tiptap/extension-code-block"
import { exitCode } from "@tiptap/pm/commands"
import { closeHistory } from "@tiptap/pm/history"
import type { Node as PMNode } from "@tiptap/pm/model"
import { Plugin, Selection, TextSelection } from "@tiptap/pm/state"
import type { NodeView } from "@tiptap/pm/view"
import { type NodeViewRendererProps, ReactRenderer } from "@tiptap/react"
import { type CodeSettings, NoteCodeBar } from "./NoteCodeBar"
import type { CodeChange, CodeField } from "./noteCodeMirror"
import { CodePreview } from "./noteCodePreview"
import { observeCodeBlock } from "./noteCodeViewport"

function languageOf(node: PMNode) {
  return typeof node.attrs.language === "string" ? node.attrs.language : ""
}

// Keep the existing node and Markdown rules. Only the editing surface changes.
export const NoteCodeBlock = CodeBlock.extend({
  addNodeView: () => (props) => new CodeView(props),
  addProseMirrorPlugins() {
    return [
      ...(this.parent?.() ?? []),
      new Plugin({ props: { handleKeyDown: enterCode } }),
    ]
  },
})

const arrows = new Map<
  string,
  ["up" | "down" | "forward" | "backward", -1 | 1]
>([
  ["ArrowUp", ["up", -1]],
  ["ArrowDown", ["down", 1]],
  ["ArrowLeft", ["backward", -1]],
  ["ArrowRight", ["forward", 1]],
])

// A nested editor is not a native cursor destination for the outer contenteditable.
function enterCode(view: NodeViewRendererProps["view"], event: KeyboardEvent) {
  const arrow = arrows.get(event.key)
  if (
    !arrow ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    event.isComposing
  )
    return false
  const { selection, doc } = view.state
  const { $head } = selection
  if (
    !(selection instanceof TextSelection) ||
    !selection.empty ||
    !$head.depth ||
    $head.parent.type.name === "codeBlock"
  )
    return false
  const [side, direction] = arrow
  const edge = direction < 0 ? $head.before() : $head.after()
  const next = Selection.findFrom(doc.resolve(edge), direction)
  if (
    next?.$head.parent.type.name !== "codeBlock" ||
    !view.endOfTextblock(side)
  )
    return false
  view.dispatch(view.state.tr.setSelection(next).scrollIntoView())
  return true
}

class CodeView implements NodeView {
  dom = document.createElement("div")
  private host = document.createElement("div")
  private fallback?: HTMLTextAreaElement
  private preview: CodePreview
  private bar?: ReactRenderer
  private unobserve: () => void
  private nearby = false
  private get editing() {
    return !!(this.field || this.fallback)
  }
  private anchor = 0
  private head = 0
  private field?: CodeField
  private settings?: CodeSettings
  private node: PMNode
  private destroyed = false
  private composing = false
  private separateHistory = true
  private forwarding = false

  constructor(private props: NodeViewRendererProps) {
    this.node = props.node
    this.dom.className =
      "note-code my-3.5 overflow-hidden whitespace-normal rounded-xl border bg-background text-foreground"
    this.dom.contentEditable = "false"
    // contenteditable can match :focus-visible even after a mouse click.
    this.dom.onpointerleave = (event) => {
      if (event.pointerType === "mouse" && this.dom.matches(":focus-within"))
        this.dom.dataset.pointerLeft = ""
    }
    this.dom.addEventListener("focusout", () => {
      delete this.dom.dataset.pointerLeft
      // Radix moves focus to a portal and restores it after closing the menu.
      requestAnimationFrame(() => this.release())
    })
    this.host.className = "note-code-host min-h-16 overflow-hidden"
    this.preview = new CodePreview(
      () => this.setSelection(this.anchor, this.head),
      (anchor, head) => {
        this.setSelection(anchor, head)
        this.forward([], anchor, head)
      },
    )
    this.host.append(this.preview.dom)
    this.dom.append(this.host)
    this.renderPreview()
    this.unobserve = observeCodeBlock(this.dom, (nearby) => {
      this.nearby = nearby
      if (nearby) this.showBar()
      else this.release()
    })
  }

  private createFallback() {
    const input = document.createElement("textarea")
    input.className =
      "block size-full min-h-16 resize-y bg-transparent p-3 font-mono text-sm whitespace-pre [&[wrap=soft]]:whitespace-pre-wrap [&[wrap=soft]]:wrap-anywhere"
    input.spellcheck = false
    input.oninput = () => this.syncFallback()
    input.onselect = () => this.syncFallback()
    input.addEventListener("compositionstart", () => {
      this.composing = true
    })
    input.addEventListener("compositionend", () => {
      this.composing = false
      if (input === document.activeElement) this.mount()
      else this.release()
    })
    input.value = this.node.textContent
    // Preserve the scroll position of a long preview during the async import.
    input.style.height = `${this.preview.dom.offsetHeight}px`
    return input
  }

  private renderPreview() {
    this.preview.render(
      this.node.textContent,
      languageOf(this.node),
      this.nearby && !this.dom.classList.contains("is-collapsed")
        ? this.settings
        : undefined,
    )
  }

  private stopEditing() {
    if (!this.editing) return
    this.fallback = undefined
    this.field?.destroy()
    this.field = undefined
    this.host.replaceChildren(this.preview.dom)
    this.renderPreview()
  }

  private release() {
    if (
      this.destroyed ||
      this.composing ||
      this.dom.matches(":focus-within, .is-fullscreen, :has([data-state=open])")
    )
      return
    this.stopEditing()
    if (!this.nearby && this.bar) {
      this.bar.destroy()
      this.bar = undefined
      this.renderPreview()
    }
  }

  private showBar() {
    if (this.bar || this.destroyed) return
    const props = this.props
    this.bar = new ReactRenderer(NoteCodeBar, {
      editor: props.editor,
      className:
        "note-code-bar flex items-center gap-0.5 border-b px-2 py-1.5 text-muted-foreground",
      props: {
        block: this.dom,
        collapsed: this.dom.classList.contains("is-collapsed"),
        initialSettings: this.settings,
        setCollapsed: (value: boolean) => this.setCollapsed(value),
        language: languageOf(this.node),
        focusCode: () => {
          if (this.destroyed || this.dom.classList.contains("is-collapsed"))
            return false
          if (this.field) this.field.focus()
          else if (this.fallback) this.fallback.focus({ preventScroll: true })
          else this.setSelection(this.anchor, this.head)
          return true
        },
        read: () => this.node.textContent,
        changeLanguage: (value: string) => {
          const pos = props.getPos()
          if (pos == null || !props.editor.isEditable) return
          props.view.dispatch(
            props.view.state.tr.setNodeAttribute(
              pos,
              "language",
              value || null,
            ),
          )
        },
        configure: (settings: CodeSettings) => {
          this.settings = settings
          if (this.field) this.field.configure(settings)
          else if (this.fallback) this.mount()
          else this.renderPreview()
        },
      },
    })
    this.dom.prepend(this.bar.element)
  }

  private mount() {
    const input = this.fallback
    if (!input || !this.settings || this.destroyed) return
    input.wrap = this.settings.wrap ? "soft" : "off"
    input.setAttribute("aria-label", this.settings.label)
    void import("./noteCodeMirror")
      .then(({ createCodeField }) => {
        if (
          input !== this.fallback ||
          this.destroyed ||
          this.field ||
          !this.settings ||
          this.composing
        )
          return
        const active = document.activeElement === input
        const { selectionStart, selectionEnd, selectionDirection } = input
        const field = createCodeField({
          parent: this.host,
          text: this.node.textContent,
          language: languageOf(this.node),
          settings: this.settings,
          edit: (changes, anchor, head) => this.forward(changes, anchor, head),
          leave: (direction) => this.leave(direction),
          history: (redo) => {
            const { editor, view } = this.props
            const changed = redo
              ? editor.commands.redo()
              : editor.commands.undo()
            if (changed) view.focus()
            return true
          },
          remove: () => this.props.editor.chain().focus().setParagraph().run(),
        })
        this.field = field
        this.separateHistory = true
        input.remove()
        this.fallback = undefined
        if (active) {
          if (selectionDirection === "backward")
            field.select(selectionEnd, selectionStart)
          else field.select(selectionStart, selectionEnd)
        }
      })
      .catch((error) => console.warn("CodeMirror unavailable", error))
  }

  private syncFallback() {
    if (!this.fallback || this.destroyed) return
    const { value, selectionStart, selectionEnd } = this.fallback
    const changes =
      value === this.node.textContent
        ? []
        : [{ from: 0, to: this.node.content.size, text: value }]
    if (this.fallback.selectionDirection === "backward")
      this.forward(changes, selectionEnd, selectionStart)
    else this.forward(changes, selectionStart, selectionEnd)
  }

  private forward(changes: CodeChange[], anchor: number, head: number) {
    const { view, getPos, editor } = this.props
    const pos = getPos()
    if (pos == null || this.destroyed || !editor.isEditable) return
    this.anchor = anchor
    this.head = head
    const base = pos + 1
    const tr = view.state.tr
    if (changes.length) {
      if (this.separateHistory) closeHistory(tr)
      this.separateHistory = false
      // Apply from the end so all offsets refer to the same pre-edit document.
      for (let i = changes.length - 1; i >= 0; i--) {
        const { text, from, to } = changes[i]
        tr.insertText(text, base + from, base + to)
      }
    }
    const selection = TextSelection.create(tr.doc, base + anchor, base + head)
    if (!tr.docChanged) {
      if (selection.eq(tr.selection)) return
      this.separateHistory = true
    }
    this.forwarding = true
    try {
      view.dispatch(tr.setSelection(selection))
    } finally {
      this.forwarding = false
    }
  }

  private leave(direction: -1 | 0 | 1) {
    if (direction && this.dom.classList.contains("is-fullscreen")) return false
    const { view, getPos } = this.props
    const pos = getPos()
    if (pos == null) return false
    if (direction === 0) {
      const edge = view.state.doc.resolve(pos + this.node.nodeSize)
      const next = edge.nodeAfter
      if (next?.type.name === "paragraph" && !next.content.size) {
        view.dispatch(
          view.state.tr
            .setSelection(TextSelection.create(view.state.doc, edge.pos + 1))
            .scrollIntoView(),
        )
      } else if (!exitCode(view.state, view.dispatch)) return false
    } else {
      const edge = pos + (direction > 0 ? this.node.nodeSize : 0)
      const next = Selection.findFrom(view.state.doc.resolve(edge), direction)
      if (!next) return false
      view.dispatch(view.state.tr.setSelection(next).scrollIntoView())
    }
    view.focus()
    return true
  }

  private setCollapsed(value: boolean) {
    if (this.dom.classList.contains("is-collapsed") === value) return
    this.dom.classList.toggle("is-collapsed", value)
    this.bar?.updateProps({ collapsed: value })
    if (value && this.editing) this.stopEditing()
    else this.renderPreview()
  }

  setSelection(anchor: number, head: number) {
    this.showBar()
    this.setCollapsed(false)
    this.anchor = Math.min(anchor, this.node.content.size)
    this.head = Math.min(head, this.node.content.size)
    if (!this.editing) {
      this.preview.cancel()
      this.fallback = this.createFallback()
      this.host.replaceChildren(this.fallback)
      this.mount()
    }
    if (this.field) this.field.select(this.anchor, this.head)
    else if (this.fallback) {
      this.fallback.focus({ preventScroll: true })
      this.fallback.setSelectionRange(
        Math.min(this.anchor, this.head),
        Math.max(this.anchor, this.head),
        anchor > head ? "backward" : "forward",
      )
    }
  }

  update(node: PMNode) {
    if (node.type !== this.node.type) return false
    const changedLanguage = languageOf(this.node) !== languageOf(node)
    const changedText = !node.content.eq(this.node.content)
    this.node = node
    if (changedLanguage) {
      this.bar?.updateProps({ language: languageOf(node) })
      this.field?.language(languageOf(node))
    }
    if (!this.editing && (changedText || changedLanguage)) this.renderPreview()
    if (changedText && !this.forwarding) {
      if (this.field) this.field.update(node.textContent)
      else if (this.fallback && this.fallback.value !== node.textContent)
        this.fallback.value = node.textContent
    }
    return true
  }
  stopEvent(event: Event) {
    return event.type !== "mousemove"
  }
  ignoreMutation() {
    return true
  }
  destroy() {
    this.destroyed = true
    this.field?.destroy()
    this.unobserve()
    this.preview.cancel()
    this.bar?.destroy()
  }
}
