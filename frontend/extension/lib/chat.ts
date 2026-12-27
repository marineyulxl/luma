import type { ConversationClip } from "./studio"

type Message = ConversationClip["messages"][number]
export type Item = Message & { busy: boolean }
export type Snapshot = Pick<
  ConversationClip,
  "platform" | "conversation_id" | "page_id"
> & { items: Item[] }
export type Mode = "all" | "recent" | "custom"

export function source(url: URL) {
  if (url.protocol !== "https:" || url.port) return
  const doubao = ["www.doubao.com", "doubao.com"].includes(url.hostname)
  if (!doubao && url.hostname !== "chatgpt.com") return
  const match = doubao
    ? /^\/chat(?:\/([\w-]{1,128}))?\/?$/.exec(url.pathname)
    : /^(?:\/c\/([\w-]{1,128}))?\/?$/.exec(url.pathname)
  if (!match) return
  return {
    platform: doubao ? ("doubao" as const) : ("chatgpt" as const),
    conversation_id: match[1] ?? null,
  }
}

export function allowed(item: Item) {
  return !item.busy && !!item.text
}
export function defaults(items: Item[]) {
  return items.flatMap((item, i) =>
    allowed(item) && item.role !== "unknown" ? [i] : [],
  )
}
export function allChecked(items: Item[], ids: number[]) {
  const selected = new Set(ids)
  return ids.length > 0 && defaults(items).every((index) => selected.has(index))
}
export function recent(items: Item[]) {
  const last = items.at(-1),
    prev = items.at(-2)
  return last?.role === "assistant" &&
    prev?.role === "user" &&
    allowed(last) &&
    allowed(prev)
    ? [items.length - 2, items.length - 1]
    : []
}

export function selected(items: Item[], ids: number[]): Message[] {
  const chosen = new Set(ids)
  let prev = -1
  return items.flatMap(({ busy, ...msg }, index) => {
    if (busy || !msg.text || !chosen.has(index)) return []
    const gap = prev !== -1 && prev + 1 !== index
    prev = index
    return [{ ...msg, gap }]
  })
}
export function unchanged(before: Item[], after: Item[], ids: number[]) {
  // Index changes may change the visible relationship between question and answer.
  return (
    ids.length > 0 &&
    ids.every(
      (i) =>
        !!before[i] && JSON.stringify(before[i]) === JSON.stringify(after[i]),
    )
  )
}
export function reselect(before: Item[], after: Item[], ids: number[]) {
  const keys = new Set(
    ids
      .map((i) => before[i])
      .filter((m) => m?.message_id)
      .map((m) => JSON.stringify(m)),
  )
  return after.flatMap((m, i) => (keys.has(JSON.stringify(m)) ? [i] : []))
}
