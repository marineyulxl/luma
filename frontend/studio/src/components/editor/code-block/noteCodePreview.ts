import type { CodeSettings } from "./NoteCodeBar"
import { findLanguage } from "./noteCodeLanguages"

// Empty markers keep the DOM selection offsets identical to the stored code.
export function lineMarker() {
  const marker = document.createElement("span")
  marker.className = "code-line-number"
  marker.setAttribute("aria-hidden", "true")
  return marker
}

export class CodePreview {
  dom = document.createElement("div")
  private revision = 0
  constructor(
    focus: () => void,
    select: (anchor: number, head: number) => void,
  ) {
    this.dom.className = "note-code-preview"
    this.dom.tabIndex = 0
    this.dom.setAttribute("role", "textbox")
    this.dom.setAttribute("aria-multiline", "true")
    this.dom.onfocus = () => {
      if (this.dom.matches(":focus-visible") && !this.dom.matches(":active"))
        focus()
    }
    this.dom.onclick = (event) => {
      const selection = window.getSelection()
      if (
        selection &&
        !selection.isCollapsed &&
        this.dom.contains(selection.anchorNode) &&
        this.dom.contains(selection.focusNode)
      ) {
        select(
          this.offset(selection.anchorNode, selection.anchorOffset),
          this.offset(selection.focusNode, selection.focusOffset),
        )
        return
      }
      const point = document.caretPositionFromPoint?.(
        event.clientX,
        event.clientY,
      )
      const range = point
        ? null
        : document.caretRangeFromPoint?.(event.clientX, event.clientY)
      const pos = this.offset(
        point?.offsetNode ?? range?.startContainer ?? null,
        point?.offset ?? range?.startOffset ?? 0,
      )
      select(pos, pos)
    }
  }
  private offset(node: Node | null, offset: number) {
    if (!node || !this.dom.contains(node)) return this.dom.textContent.length
    const range = document.createRange()
    range.selectNodeContents(this.dom)
    range.setEnd(node, offset)
    return range.toString().length
  }

  cancel() {
    this.revision++
  }

  render(text: string, tag: string, settings?: CodeSettings) {
    const revision = ++this.revision
    // In white-space: pre a final newline doesn't add another visible row.
    const lines = text.split("\n")
    this.dom.style.setProperty(
      "--preview-lines",
      String(lines.length - Number(text.endsWith("\n"))),
    )
    if (!settings) {
      this.dom.textContent = text
      return
    }
    this.dom.setAttribute("aria-label", settings.label)
    this.dom.classList.toggle("is-wrapped", settings.wrap)
    this.dom.classList.toggle("has-lines", settings.lines)
    if (settings.lines) {
      this.dom.style.setProperty(
        "--line-digits",
        `${String(lines.length).length}ch`,
      )
      const fragment = document.createDocumentFragment()
      lines.forEach((line, i) => {
        if (i) fragment.append("\n")
        fragment.append(lineMarker(), line)
      })
      this.dom.replaceChildren(fragment)
    } else this.dom.textContent = text
    const syntax = findLanguage(tag)
    if (!syntax || !text) return
    const current = () => this.revision === revision
    void import("./highlightPreview")
      .then(async ({ highlightPreview }) => {
        if (!current()) return
        const fragment = await highlightPreview(
          syntax,
          tag,
          text,
          settings,
          current,
        )
        if (fragment && current()) this.dom.replaceChildren(fragment)
      })
      .catch((error) => console.warn("Code preview unavailable", error))
  }
}
