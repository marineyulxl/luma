import { defaultHighlightStyle } from "@codemirror/language"
import { oneDarkHighlightStyle } from "@codemirror/theme-one-dark"
import { highlightCode } from "@lezer/highlight"
import { StyleModule } from "style-mod"
import type { CodeSettings } from "./NoteCodeBar"
import type { findLanguage } from "./noteCodeLanguages"
import { lineMarker } from "./noteCodePreview"

// Reuse the editor's language parsers and colors without an EditorView.
export async function highlightPreview(
  language: NonNullable<ReturnType<typeof findLanguage>>,
  tag: string,
  text: string,
  settings: CodeSettings,
  current: () => boolean,
) {
  const support = await language.load(tag)
  if (!current()) return
  const parser =
    "language" in support ? support.language.parser : support.parser
  const style =
    settings.theme === "dark" ? oneDarkHighlightStyle : defaultHighlightStyle
  if (style.module) StyleModule.mount(document, style.module)
  const fragment = document.createDocumentFragment()
  if (settings.lines) fragment.append(lineMarker())
  highlightCode(
    text,
    parser.parse(text),
    style,
    (value, classes) => {
      if (!classes) fragment.append(value)
      else {
        const span = document.createElement("span")
        span.className = classes
        span.textContent = value
        fragment.append(span)
      }
    },
    () => {
      fragment.append("\n")
      if (settings.lines) fragment.append(lineMarker())
    },
  )
  return fragment
}
