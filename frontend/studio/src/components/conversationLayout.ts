import "./conversationLayout.css"

const allowed = new Set(
  "p h1 h2 h3 h4 h5 h6 strong em del code pre blockquote ol ul li table thead tbody tr td th card row column bar dot checked unchecked hr".split(
    " ",
  ),
)
const inline = new Set([
  "strong",
  "em",
  "del",
  "code",
  "bar",
  "dot",
  "checked",
  "unchecked",
])
const semantic = new Set([
  "table",
  "thead",
  "tbody",
  "tr",
  "td",
  "th",
  "strong",
  "em",
  "del",
  "code",
  "pre",
  "blockquote",
  "hr",
])

// Only offsets and a fixed visual vocabulary cross the trust boundary.
export function renderLayout(text: string, layout: unknown) {
  const root = document.createElement("div")
  root.className = "conversation-layout"
  const fallback = () => {
    root.textContent = text
    return root
  }
  if (!Array.isArray(layout) || layout.length > 5000) return fallback()
  const stack = [{ el: root, end: text.length }]
  let cursor = 0
  function append(el: HTMLElement, end: number) {
    const value = text.slice(cursor, end)
    if (value) el.append(document.createTextNode(value))
    cursor = end
  }
  for (const span of layout) {
    if (!Array.isArray(span) || span.length !== 5) return fallback()
    const [start, end, kind, size, color] = span
    if (
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      start < cursor ||
      start > end ||
      !allowed.has(kind)
    )
      return fallback()
    while (stack.length > 1 && start >= stack[stack.length - 1]!.end) {
      const prev = stack.pop()!
      append(prev.el, prev.end)
    }
    const parent = stack[stack.length - 1]!
    if (end > parent.end || stack.length > 48) return fallback()
    append(parent.el, start)
    const el = document.createElement(
      semantic.has(kind) ? kind : inline.has(kind) ? "span" : "div",
    )
    el.className = `clip-${kind}`
    if (/^h[1-6]$/.test(kind)) {
      el.setAttribute("role", "heading")
      el.setAttribute("aria-level", kind.slice(1))
    }
    if (kind === "checked" || kind === "unchecked")
      el.textContent = kind === "checked" ? "☑" : "☐"
    if (
      (kind === "bar" || kind === "dot") &&
      typeof color === "string" &&
      /^[a-f0-9]{6}$/.test(color)
    ) {
      el.style.backgroundColor = `#${color}`
      if (kind === "bar" && Number.isInteger(size) && size > 0 && size <= 1000)
        el.style.flexGrow = String(size)
    }
    parent.el.append(el)
    if (end > start) stack.push({ el, end })
  }
  for (const entry of stack.reverse()) append(entry.el, entry.end)
  return root
}
