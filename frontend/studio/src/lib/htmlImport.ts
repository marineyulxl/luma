import { TaskItem, TaskList } from "@tiptap/extension-list"
import { TableKit } from "@tiptap/extension-table"
import { DOMParser as ProseMirrorParser } from "@tiptap/pm/model"
import { getSchema } from "@tiptap/react"
import StarterKit from "@tiptap/starter-kit"
import type { Document_Input } from "@/client"
import { importHtml } from "../../../shared/htmlSnapshot"

const parser = ProseMirrorParser.fromSchema(
  getSchema([
    StarterKit,
    TaskList,
    TaskItem.configure({ nested: true }),
    TableKit,
  ]),
)
// In the editable copy, pair a segmented bar with its aligned labels.
// Do not infer pairings when widths differ or a row contains other content.
function editableCharts(body: HTMLElement) {
  for (const row of body.querySelectorAll<HTMLElement>("div,section")) {
    const labels = row.nextElementSibling
    if (
      !(labels instanceof HTMLElement) ||
      !body.contains(row) ||
      [row, labels].some(
        (el) =>
          el.style.display !== "flex" ||
          el.style.flexDirection.startsWith("column") ||
          Array.from(el.childNodes).some(
            (child) =>
              child.nodeType === Node.TEXT_NODE && child.textContent?.trim(),
          ),
      )
    )
      continue
    const bars = Array.from(row.children)
    const names = Array.from(labels.children)
    if (
      bars.length < 2 ||
      bars.length > 12 ||
      names.length !== bars.length ||
      bars.some((bar, i) => {
        const label = names[i]
        return (
          !(bar instanceof HTMLElement) ||
          !(label instanceof HTMLElement) ||
          !bar.style.backgroundColor ||
          !bar.style.width ||
          bar.style.width !== label.style.width ||
          !bar.textContent?.trim() ||
          !label.textContent?.trim() ||
          bar.childElementCount ||
          label.childElementCount
        )
      })
    )
      continue
    const table = document.createElement("table")
    for (const group of [names, bars]) {
      const tr = table.insertRow()
      for (const item of group) {
        const cell = document.createElement(group === names ? "th" : "td")
        cell.textContent = item.textContent
        tr.append(cell)
      }
    }
    row.replaceWith(table)
    labels.remove()
  }
}

export function parseHtml(source: string, filename = "") {
  const { body, title } = importHtml(source)
  const snapshot = body.innerHTML
  editableCharts(body)
  const doc = parser.parse(body)
  doc.check()
  return {
    source: snapshot,
    title: (title || filename.replace(/\.html?$/i, "")).slice(0, 1024),
    body: doc.toJSON() as Document_Input,
  }
}
