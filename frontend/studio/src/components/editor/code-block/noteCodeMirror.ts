import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completionKeymap,
  completionStatus,
} from "@codemirror/autocomplete"
import { defaultKeymap, indentWithTab } from "@codemirror/commands"
import {
  bracketMatching,
  defaultHighlightStyle,
  indentOnInput,
  syntaxHighlighting,
} from "@codemirror/language"
import { Compartment, EditorState } from "@codemirror/state"
import { oneDark } from "@codemirror/theme-one-dark"
import {
  drawSelection,
  EditorView,
  keymap,
  lineNumbers,
} from "@codemirror/view"
import type { CodeSettings } from "./NoteCodeBar"
import { findLanguage } from "./noteCodeLanguages"

export type CodeChange = { from: number; to: number; text: string }

type FieldOptions = {
  parent: HTMLElement
  text: string
  settings: CodeSettings
  language: string
  edit: (changes: CodeChange[], anchor: number, head: number) => void
  leave: (direction: -1 | 0 | 1) => boolean
  history: (redo: boolean) => boolean
  remove: () => boolean
}
export type CodeField = ReturnType<typeof createCodeField>

// Keep sizing in the lazy editor. One Dark supplies its own gutters and caret.
const layout = EditorView.theme({
  "&": { height: "100%", fontSize: "0.875rem" },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": {
    fontFamily: "var(--font-mono)",
    lineHeight: "1.65",
    overflow: "auto",
  },
  ".cm-content": { paddingBlock: "0.75rem", minHeight: "4rem" },
  ".cm-line": { paddingInline: "0.75rem" },
})
const light = [
  syntaxHighlighting(defaultHighlightStyle),
  EditorView.theme({
    "&": { backgroundColor: "var(--background)", color: "var(--foreground)" },
    ".cm-gutters": {
      backgroundColor: "transparent",
      color: "var(--muted-foreground)",
      borderColor: "var(--border)",
    },
  }),
]

function appearance(settings: CodeSettings) {
  return [
    settings.theme === "dark" ? oneDark : light,
    settings.wrap ? EditorView.lineWrapping : [],
    settings.lines ? lineNumbers() : [],
    EditorView.contentAttributes.of({ "aria-label": settings.label }),
  ]
}

export function createCodeField(options: FieldOptions) {
  const look = new Compartment()
  const syntax = new Compartment()
  let syncing = false
  let generation = 0
  function leaveAtEdge(direction: 1 | -1, vertical: boolean) {
    return (view: EditorView) => {
      const { main } = view.state.selection
      if (!main.empty || view.composing || completionStatus(view.state))
        return false
      const { doc } = view.state
      if (vertical) {
        if (doc.lineAt(main.head).number !== (direction < 0 ? 1 : doc.lines))
          return false
      } else if (main.head !== (direction < 0 ? 0 : doc.length)) return false
      return options.leave(direction)
    }
  }
  const view = new EditorView({
    parent: options.parent,
    state: EditorState.create({
      doc: options.text,
      extensions: [
        EditorState.lineSeparator.of("\n"),
        layout,
        look.of(appearance(options.settings)),
        syntax.of([]),
        drawSelection(),
        indentOnInput(),
        bracketMatching(),
        closeBrackets(),
        autocompletion(),
        keymap.of([
          {
            key: "Mod-z",
            run: () => options.history(false),
            shift: () => options.history(true),
          },
          { key: "Mod-y", run: () => options.history(true) },
          { key: "Mod-Enter", run: () => options.leave(0) },
          { key: "ArrowLeft", run: leaveAtEdge(-1, false) },
          { key: "ArrowRight", run: leaveAtEdge(1, false) },
          { key: "ArrowUp", run: leaveAtEdge(-1, true) },
          { key: "ArrowDown", run: leaveAtEdge(1, true) },
          {
            key: "Backspace",
            run: (v) => !v.state.doc.length && options.remove(),
          },
          ...completionKeymap,
          ...closeBracketsKeymap,
          indentWithTab,
          ...defaultKeymap,
        ]),
        EditorView.updateListener.of((update) => {
          if (
            syncing ||
            (!update.docChanged &&
              !update.selectionSet &&
              !update.focusChanged) ||
            !update.view.hasFocus
          )
            return
          const { anchor, head } = update.state.selection.main
          const changes: CodeChange[] = []
          update.changes.iterChanges((from, to, _start, _end, inserted) => {
            changes.push({ from, to, text: inserted.toString() })
          })
          options.edit(changes, anchor, head)
        }),
      ],
    }),
  })
  function language(value: string) {
    const version = ++generation
    view.dispatch({ effects: syntax.reconfigure([]) })
    const item = findLanguage(value)
    if (!item) return
    void item
      .load(value)
      .then((extension) => {
        if (generation === version)
          view.dispatch({ effects: syntax.reconfigure(extension) })
      })
      .catch((error) => console.warn("Code language unavailable", error))
  }
  language(options.language)
  return {
    language,
    focus: () => view.focus(),
    configure(settings: CodeSettings) {
      view.dispatch({ effects: look.reconfigure(appearance(settings)) })
    },
    select(anchor: number, head: number) {
      syncing = true
      try {
        view.dispatch({ selection: { anchor, head } })
        view.focus()
      } finally {
        syncing = false
      }
    },
    update(text: string) {
      if (view.state.doc.toString() === text) return
      syncing = true
      try {
        view.dispatch({
          changes: { from: 0, to: view.state.doc.length, insert: text },
        })
      } finally {
        syncing = false
      }
    },
    destroy() {
      generation++
      view.destroy()
    },
  }
}
