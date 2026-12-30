import { captureHtml } from "../../shared/htmlSnapshot"
import { type Item, type SourceItem, source } from "./chat"
import { chatControls, chatGptMessages } from "./chatgpt"
import { captureLayout } from "./layout"

const skip =
  '[inert],button,[role="button"],textarea,input,select,script,style,svg,nav,[hidden],[aria-hidden="true"],[contenteditable="true"],[data-testid="attachment_file_item"]'
const media =
  'img,video,audio,canvas,iframe,[data-testid="attachment_file_item"]'
const generating =
  '[aria-busy="true"],.result-streaming,[data-is-streaming="true"]'
function rendered(el: Element) {
  return (
    !el.closest('[hidden],[inert],[aria-hidden="true"]') &&
    el.getClientRects().length > 0 &&
    getComputedStyle(el).visibility !== "hidden"
  )
}
function visible(el: Element) {
  return !el.closest(skip) && rendered(el)
}
function plain(node: Node, excluded: string): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? ""
  if (
    !(node instanceof HTMLElement) ||
    node.matches(excluded) ||
    node.matches(media)
  )
    return ""
  const style = getComputedStyle(node)
  if (style.display === "none" || style.visibility === "hidden") return ""
  if (node.tagName === "BR") return "\n"
  if (node.tagName === "PRE")
    return `\n\`\`\`\n${plainChildren(node.querySelector("code") ?? node, excluded)}\n\`\`\`\n`
  const value = plainChildren(node, excluded)
  if (node.tagName === "LI")
    return (
      (node.parentElement?.tagName === "OL"
        ? `${Array.from(node.parentElement.children).indexOf(node) + 1}. `
        : "• ") +
      value.trim() +
      "\n"
    )
  if (node.matches("th,td")) return `${value}\t`
  return node.matches("p,div,section,h1,h2,h3,h4,h5,h6,tr,blockquote")
    ? `${value}\n`
    : value
}
function plainChildren(el: Element, excluded: string) {
  return Array.from(el.childNodes, (child) => plain(child, excluded)).join("")
}
function doubaoMessages() {
  const selector = '[data-testid="message_content"]'
  const textSelector = '[data-testid="message_text_content"]'
  let roots = Array.from(
    document.querySelectorAll<HTMLElement>(selector),
  ).filter(visible)
  if (!roots.length)
    roots = Array.from(
      document.querySelectorAll<HTMLElement>(textSelector),
    ).filter(visible)
  return roots
    .filter((el) => !el.parentElement?.closest(selector))
    .map((el) => {
      const parts = Array.from(el.querySelectorAll(textSelector)).filter(
        (part) => visible(part) && !part.parentElement?.closest(textSelector),
      )
      const role: Item["role"] = el.closest('[data-testid="send_message"]')
        ? "user"
        : el.closest('[data-testid="receive_message"]')
          ? "assistant"
          : "unknown"
      return { el, role, parts: parts.length ? parts : [el] }
    })
}

function chatMessages() {
  return chatGptMessages(skip).flatMap(({ role, parts }) => {
    const shown: Node[] = []
    let el: HTMLElement | undefined
    for (const part of parts) {
      const element = part instanceof HTMLElement ? part : part.parentElement
      if (!element || element.closest(`${skip},${chatControls}`)) continue
      const anchor = rendered(element)
        ? element
        : getComputedStyle(element).display === "contents"
          ? Array.from(element.querySelectorAll<HTMLElement>("*")).find(visible)
          : undefined
      if (!anchor) continue
      el ??= anchor
      shown.push(part)
    }
    return el ? [{ el, role, parts: shown }] : []
  })
}

// 清单勾选可能只出现在 HTML 快照中，正文不变时也要核对。
function checklist(parts: Node[]) {
  const selector = 'input[type="checkbox"],[role="checkbox"]'
  return parts
    .flatMap((part) => {
      if (!(part instanceof HTMLElement)) return []
      return part.matches(selector)
        ? [part]
        : Array.from(part.querySelectorAll(selector))
    })
    .filter(rendered)
    .map((el) => (el.matches(':checked,[aria-checked="true"]') ? "1" : "0"))
    .join("")
}

export function extract(mode: "preview" | "verify" = "preview") {
  const site = source(new URL(location.href))
  if (!site) throw Error("unsupported")
  const doubao = site.platform === "doubao"
  const excluded = doubao ? skip : `${skip},${chatControls}`
  const messages = doubao ? doubaoMessages() : chatMessages()
  const rows = messages
    .map(({ el, role, parts }) => {
      const container =
        el.closest<HTMLElement>(
          doubao
            ? '[data-testid="send_message"],[data-testid="receive_message"],article'
            : '[data-message-author-role],[data-turn="assistant"],[data-turn="user"]',
        ) ?? el
      const text = parts
        .map((part) => plain(part, excluded).trim())
        .filter(Boolean)
        .join("\n\n")
      const raw =
        el.closest<HTMLElement>("[data-message-id]")?.dataset.messageId ?? ""
      const time = container
        .querySelector("time[datetime]")
        ?.getAttribute("datetime")
      const format = mode === "preview" && role !== "user"
      const item: SourceItem = {
        role,
        text,
        checklist: checklist(parts),
        html: format ? captureHtml(parts, text, excluded) : undefined,
        layout:
          format && !doubao ? captureLayout(parts, text, excluded) : undefined,
        message_id: /^[\w-]{1,128}$/.test(raw) ? raw : null,
        occurred_at:
          time &&
          /(Z|[+-]\d\d:\d\d)$/.test(time) &&
          Number.isFinite(Date.parse(time))
            ? new Date(time).toISOString()
            : null,
        missing_media:
          parts.some(
            (p) =>
              p instanceof HTMLElement &&
              (p.matches(media) || !!p.querySelector(media)),
          ) ||
          !!container.querySelector('[data-testid="attachment_file_item"]'),
        busy:
          !!container.closest(generating) ||
          parts.some(
            (p) =>
              p instanceof HTMLElement &&
              (p.matches(generating) || !!p.querySelector(generating)),
          ),
      }
      return { el, item }
    })
    .filter(
      ({ item }) => doubao || item.text || item.missing_media || item.busy,
    )
  const last = rows.at(-1)
  if (
    last &&
    last.item.role !== "user" &&
    Array.from(
      document.querySelectorAll(
        '[data-testid="stop-button"],[data-testid="stop_generation"],button[aria-label*="停止生成"],button[aria-label*="Stop generating"]',
      ),
    ).some(rendered)
  )
    last.item.busy = true
  const ids = new Set<string>()
  const duplicates = new Set<string>()
  for (const { item } of rows) {
    if (item.message_id) {
      if (ids.has(item.message_id)) duplicates.add(item.message_id)
      ids.add(item.message_id)
    }
  }
  for (const { item } of rows)
    if (item.message_id && duplicates.has(item.message_id))
      item.message_id = null
  return { site, rows }
}
