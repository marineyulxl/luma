import { TableView } from "@tiptap/extension-table"
import type { Node } from "@tiptap/pm/model"
import { TextSelection } from "@tiptap/pm/state"
import { addColumn, addRow, TableMap } from "@tiptap/pm/tables"
import type { EditorView } from "@tiptap/pm/view"
import i18n from "i18next"
import "./NoteTable.css"

export class NoteTableView extends TableView {
  constructor(
    node: Node,
    minWidth: number,
    view: EditorView,
    attributes?: Record<string, unknown>,
  ) {
    super(node, minWidth, view, attributes)
    const frame = document.createElement("div")
    frame.className = "table-frame"
    this.dom.append(frame)
    frame.append(this.table)
    for (const axis of ["column", "row"] as const) {
      const button = document.createElement("button")
      button.type = "button"
      button.className = `table-append table-append-${axis}`
      button.contentEditable = "false"
      button.title = i18n.t(
        axis === "row" ? "note.table.addRow" : "note.table.addColumn",
      )
      button.setAttribute("aria-label", button.title)
      button.onmousedown = (event) => event.preventDefault()
      button.onclick = () => this.appendAtEdge(view, axis)
      frame.append(button)
    }
  }

  stopEvent(event: Event) {
    return event.target instanceof HTMLButtonElement
  }

  private appendAtEdge(view: EditorView, axis: "row" | "column") {
    if (!view.editable) return
    // Resolve this table independently of the editor's current selection.
    const tableStart = view.posAtDOM(this.contentDOM, 0)
    const map = TableMap.get(this.node)
    const rect = {
      tableStart,
      table: this.node,
      map,
      top: 0,
      left: 0,
      right: map.width,
      bottom: map.height,
    }
    const tr = view.state.tr
    if (axis === "row") addRow(tr, rect, map.height)
    else addColumn(tr, rect, map.width)
    const updated = tr.doc.nodeAt(tableStart - 1)
    if (!updated) return
    const updatedMap = TableMap.get(updated)
    const index = axis === "row" ? map.height * updatedMap.width : map.width
    const cell = tableStart + updatedMap.map[index]
    tr.setSelection(TextSelection.near(tr.doc.resolve(cell + 1)))
    view.dispatch(tr.scrollIntoView())
    view.focus()
  }
}
