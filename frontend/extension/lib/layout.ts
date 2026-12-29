import type { Item } from "./chat"

type Span = NonNullable<Item["layout"]>[number]
const tags = new Set(
  "p h1 h2 h3 h4 h5 h6 strong em del code pre blockquote ol ul li table thead tbody tr td th hr".split(
    " ",
  ),
)
function color(css: string) {
  const rgb = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(css)
  return rgb
    ? rgb
        .slice(1)
        .map((n) => Number(n).toString(16).padStart(2, "0"))
        .join("")
    : ""
}

// Refer only to text already present in the preview. Never store HTML or attributes.
export function captureLayout(
  parts: Node[],
  text: string,
  excluded: string,
  range?: Range,
): Item["layout"] {
  const spans: Span[] = []
  let cursor = 0
  function visit(node: Node, depth: number) {
    if (
      depth > 45 ||
      spans.length >= 5000 ||
      (range && !range.intersectsNode(node))
    )
      return
    if (node.nodeType === Node.TEXT_NODE) {
      const raw = node.textContent ?? ""
      const value = raw
        .slice(
          node === range?.startContainer ? range.startOffset : 0,
          node === range?.endContainer ? range.endOffset : undefined,
        )
        .trim()
      if (!value) return
      const at = text.indexOf(value, cursor)
      if (at >= 0) cursor = at + value.length
      return
    }
    if (
      !(node instanceof HTMLElement) ||
      (node.matches(excluded) &&
        !node.matches('input[type="checkbox"],[role="checkbox"]'))
    )
      return
    const style = getComputedStyle(node)
    if (style.display === "none" || style.visibility === "hidden") return
    const name = node.localName
    let kind = tags.has(name) ? name : ""
    let size = 0
    let fill = ""
    const parent = node.parentElement
    const bg = color(style.backgroundColor)
    const flex = style.display.includes("flex")
    const box = node.getBoundingClientRect()
    if (node.matches('[role="checkbox"],input[type="checkbox"]')) {
      kind = (
        node instanceof HTMLInputElement
          ? node.checked
          : node.getAttribute("aria-checked") === "true"
      )
        ? "checked"
        : "unchecked"
    } else if (
      !kind &&
      bg &&
      box.width > 0 &&
      box.height > 0 &&
      box.height <= 44 &&
      parent &&
      getComputedStyle(parent).display.includes("flex")
    ) {
      kind = box.width <= 16 ? "dot" : "bar"
      fill = bg
      size = Math.max(
        1,
        Math.min(
          1000,
          Math.round(
            (box.width / Math.max(1, parent.getBoundingClientRect().width)) *
              1000,
          ),
        ),
      )
    } else if (
      !kind &&
      parseFloat(style.borderRadius) >= 6 &&
      parseFloat(style.borderTopWidth) > 0 &&
      box.width > 100
    ) {
      kind = "card"
    } else if (!kind && flex) {
      kind = style.flexDirection.startsWith("row") ? "row" : "column"
    } else if (
      !kind &&
      (name === "b" ||
        (Number(style.fontWeight) >= 600 &&
          node.matches("span,div") &&
          !node.querySelector("div,p")))
    ) {
      kind = "strong"
    } else if (!kind && name === "i") kind = "em"
    else if (
      !kind &&
      node.matches("div,section") &&
      !node.querySelector("div,section,p,ul,ol,table,pre") &&
      node.textContent?.trim()
    )
      kind = "p"
    const index = spans.length
    const span: Span = [cursor, cursor, kind, size, fill]
    if (kind) spans.push(span)
    for (const child of node.childNodes) visit(child, depth + 1)
    if (kind) {
      span[1] = cursor
      if (
        cursor === span[0] &&
        !["hr", "checked", "unchecked", "dot", "bar"].includes(kind)
      )
        spans.splice(index, 1)
      else while (span[0] < cursor && /\s/.test(text[span[0]] ?? "")) span[0]++
    }
  }
  for (const part of parts) visit(part, 0)
  if (!spans.length || spans.length >= 5000) return
  // Leading whitespace belongs outside a block, including nested child ranges.
  const stack: Span[] = []
  for (const span of spans) {
    while (stack.length && span[0] >= stack[stack.length - 1]![1]) stack.pop()
    if (stack.length) span[0] = Math.max(span[0], stack[stack.length - 1]![0])
    span[1] = Math.max(span[0], span[1])
    if (span[1] > span[0]) stack.push(span)
  }
  return spans
}
