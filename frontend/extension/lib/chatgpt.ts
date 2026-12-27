import type { Item } from "./chat"

const author = "[data-message-author-role]"
const scopedRole = '[data-turn="user"],[data-turn="assistant"]'
const turn = `[data-turn-key],[data-turn-transcript],${scopedRole},[data-testid^="conversation-turn-"]`
const body = ".markdown,.markdown-body,.whitespace-pre-wrap"
const heading = "h1,h2,h3,h4,h5,h6,[role=heading]"
const controls =
  'aside,header,footer,form,time,[role="toolbar"],[role="menu"],[role="status"],[role="textbox"],[contenteditable]:not([contenteditable="false"]),[data-testid$="-actions"]'
export const chatControls = `${controls},.sr-only`

type Role = Item["role"]
type Message = { role: Role; parts: Node[] }

function explicitRole(el: HTMLElement): Role {
  const role = el.dataset.messageAuthorRole ?? el.dataset.turn
  return role === "assistant" || role === "user" ? role : "unknown"
}

function speaker(el: HTMLElement): Role | undefined {
  if (el.matches(`${author},${scopedRole}`)) return explicitRole(el)
  if (el.closest(`${body},pre,code,blockquote`)) return
  const label = (el.getAttribute("aria-label") || el.textContent)
    .trim()
    .replace(/[：:]$/, "")
    .replace(/\s+/g, " ")
  if (/^(你\s*[说說]|You said)$/i.test(label)) return "user"
  if (/^(ChatGPT\s*[说說]|ChatGPT said)$/i.test(label)) return "assistant"
}

function fromAuthor(el: HTMLElement, excluded: string): Message {
  const role = explicitRole(el)
  const selector =
    role === "assistant" ? ".markdown,.markdown-body" : ".whitespace-pre-wrap"
  const parts = Array.from(el.querySelectorAll<HTMLElement>(selector)).filter(
    (part) =>
      !part.closest(excluded) &&
      !part.parentElement?.closest(selector) &&
      part.checkVisibility(),
  )
  return { role, parts: parts.length ? parts : [el] }
}

// A turn may wrap both speakers. Only descend through wrappers on the path
// to a speaker change, leaving paragraphs, lists and code intact for plain().
function splitTurn(root: HTMLElement, excluded: string): Message[] {
  const messages: Message[] = []
  const boundaries = new Map<Node, Role>()
  const wrappers = new Set<Node>()
  for (const el of root.querySelectorAll<HTMLElement>(
    `${heading},${author},${scopedRole}`,
  )) {
    if (
      el.parentElement?.closest(author) ||
      el.closest(`${excluded},${controls}`)
    )
      continue
    const role = speaker(el)
    if (
      !role ||
      (!el.checkVisibility({ visibilityProperty: true }) &&
        getComputedStyle(el).display !== "contents")
    )
      continue
    boundaries.set(el, role)
    for (
      let parent = el.parentElement;
      parent && parent !== root;
      parent = parent.parentElement
    )
      wrappers.add(parent)
  }
  let current: Message | undefined
  function begin(role: Role) {
    const message: Message = { role, parts: [] }
    messages.push(message)
    return message
  }
  function visit(node: Node) {
    const role = boundaries.get(node)
    if (role && node instanceof HTMLElement) {
      if (node.matches(author)) {
        messages.push(fromAuthor(node, excluded))
        current = undefined
      } else if (node.matches(scopedRole)) {
        messages.push(...splitTurn(node, excluded))
        current = undefined
      } else {
        current = begin(role)
      }
      return
    }
    if (wrappers.has(node)) {
      node.childNodes.forEach(visit)
      return
    }
    if (
      node instanceof HTMLElement &&
      node.matches(`${excluded},${chatControls}`)
    )
      return
    if (current) {
      if (node.nodeType === Node.TEXT_NODE && !node.textContent?.trim()) return
      current.parts.push(node)
    } else if (node instanceof HTMLElement) {
      // No readable speaker label. Keep support for the previous body markers.
      if (
        node.matches(body) ||
        (node.matches(".text-size-chat") &&
          !node.querySelector(`${body},.text-size-chat`))
      ) {
        const hint = node.closest<HTMLElement>("[data-turn]")?.dataset.turn
        const inferred = node.matches(".markdown,.markdown-body")
          ? "assistant"
          : node.matches(".text-size-chat.whitespace-pre-wrap")
            ? "user"
            : "unknown"
        begin(
          hint === "user" || hint === "assistant" ? hint : inferred,
        ).parts.push(node)
      } else if (node.querySelector(`${body},.text-size-chat`)) {
        node.childNodes.forEach(visit)
      }
    }
  }
  if (!boundaries.size && root.matches(scopedRole))
    current = begin(explicitRole(root))
  root.childNodes.forEach(visit)
  return messages
}

export function chatGptMessages(excluded: string): Message[] {
  const selector = `${author},${turn}`
  const messages: Message[] = []
  for (const root of document.querySelectorAll<HTMLElement>(selector)) {
    if (
      root.parentElement?.closest(selector) ||
      root.closest(`${excluded},${chatControls}`)
    )
      continue
    if (root.matches(author)) {
      messages.push(fromAuthor(root, excluded))
    } else {
      messages.push(...splitTurn(root, excluded))
    }
  }
  return messages
}
