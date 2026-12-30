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
// 排版随悬停、主题和窗口宽度变化。只核对消息本身，收藏仍使用预览时的快照。
export type SourceItem = Item & { checklist?: string }

function sameMessage(a: SourceItem | undefined, b: SourceItem | undefined) {
  return (
    !!a &&
    !!b &&
    allowed(a) &&
    allowed(b) &&
    a.message_id === b.message_id &&
    a.role === b.role &&
    a.text === b.text &&
    a.occurred_at === b.occurred_at &&
    a.missing_media === b.missing_media &&
    a.checklist === b.checklist
  )
}

export function unchanged(
  before: SourceItem[],
  after: SourceItem[],
  ids: number[],
) {
  // 提交前仍按原位置核对，避免把不同分支的问答拼在一起。
  return ids.length > 0 && ids.every((i) => sameMessage(before[i], after[i]))
}
export function reselect(
  before: SourceItem[],
  after: SourceItem[],
  ids: number[],
) {
  const selected = new Map<string, SourceItem>()
  for (const i of ids) {
    const item = before[i]
    if (item?.message_id) selected.set(item.message_id, item)
  }
  return after.flatMap((item, i) =>
    item.message_id && sameMessage(selected.get(item.message_id), item)
      ? [i]
      : [],
  )
}
