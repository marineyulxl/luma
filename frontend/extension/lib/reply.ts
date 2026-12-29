import { captureHtml } from "../../shared/htmlSnapshot"
import type { Item } from "./chat"
import { captureLayout } from "./layout"

const blocked =
  '[data-message-author-role="user"],[data-turn="user"],[contenteditable="true"],textarea,input:not([type="checkbox"]),form,nav,aside,[hidden],[inert],[aria-hidden="true"]'
const streaming =
  '.result-streaming,[data-is-streaming="true"],[aria-busy="true"]'

function structure(node: Element) {
  const path: string[] = []
  for (
    let el: Element | null = node;
    el && path.length < 12;
    el = el.parentElement
  ) {
    const markers = [
      "data-turn-key",
      "data-turn-transcript",
      "data-turn",
      "data-message-author-role",
      "data-message-id",
      "dir",
      "role",
    ].filter((key) => el?.hasAttribute(key))
    const classes = [
      "markdown",
      "markdown-body",
      "text-size-chat",
      "whitespace-pre-wrap",
    ].filter((key) => el?.classList.contains(key))
    path.push(
      [
        /^(DIV|P|MAIN|ARTICLE|SECTION|SPAN|BODY|HTML|PRE|CODE|LI|UL|OL|STRONG)$/.test(
          el.tagName,
        )
          ? el.tagName
          : "*",
        ...markers,
        ...classes,
      ].join("."),
    )
  }
  return path.join(" ← ")
}

// Capture only after the user explicitly identifies the selection as a reply.
export function selectedReply() {
  const selection = window.getSelection()
  if (selection?.rangeCount !== 1 || selection.isCollapsed) return
  const range = selection.getRangeAt(0).cloneRange()
  const start = range.startContainer
  const el = start instanceof Element ? start : start.parentElement
  const text = selection.toString().trim()
  const original = range.toString()
  if (
    !el ||
    !text ||
    text.length > 200000 ||
    el.closest(blocked) ||
    range.cloneContents().querySelector(blocked)
  )
    return
  const valid = () =>
    el.isConnected &&
    range.startContainer === start &&
    range.toString() === original &&
    !el.closest(`${blocked},${streaming}`) &&
    !range.cloneContents().querySelector(`${blocked},${streaming}`) &&
    !Array.from(
      document.querySelectorAll(
        '[data-testid="stop-button"],button[aria-label*="停止生成"],button[aria-label*="Stop generating"]',
      ),
    ).some((button) => button.getClientRects().length)
  if (!valid()) return
  const item: Item = {
    role: "assistant",
    html: captureHtml(
      [
        range.commonAncestorContainer instanceof Element
          ? range.commonAncestorContainer
          : el,
      ],
      text,
      blocked,
      range,
    ),
    layout: captureLayout(
      [
        range.commonAncestorContainer instanceof Element
          ? range.commonAncestorContainer
          : el,
      ],
      text,
      `${blocked},script,style,button`,
      range,
    ),
    text,
    message_id: null,
    occurred_at: null,
    missing_media: !!range
      .cloneContents()
      .querySelector("img,video,audio,iframe,canvas"),
    busy: false,
  }
  return { item, valid, structure: structure(el) }
}
