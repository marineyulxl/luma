import { defaultHighlightStyle } from "@codemirror/language"
import { oneDarkHighlightStyle } from "@codemirror/theme-one-dark"
import { highlightTree } from "@lezer/highlight"
import { StyleModule } from "style-mod"
import type { CodeSettings } from "./NoteCodeBar"
import type { findLanguage } from "./noteCodeLanguages"

export async function highlightRanges(
  language: NonNullable<ReturnType<typeof findLanguage>>,
  tag: string,
  text: string,
  settings: CodeSettings,
  ranges: [number, number, string][],
) {
  const support = await language.load(tag)
  const parser =
    "language" in support ? support.language.parser : support.parser
  const style =
    settings.theme === "dark" ? oneDarkHighlightStyle : defaultHighlightStyle
  if (style.module) StyleModule.mount(document, style.module)
  highlightTree(parser.parse(text), style, (from, to, cls) =>
    ranges.push([from, to, cls]),
  )
}
