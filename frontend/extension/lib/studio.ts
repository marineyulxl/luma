import type {
  ClipResult,
  ConversationClip,
} from "../../studio/src/client/types.gen"

export type { ClipResult, ConversationClip }
export const origin = new URL(
  import.meta.env.WXT_STUDIO_ORIGIN || "http://localhost:5173",
).origin
export type Link = {
  tab: number
  documentId: string
  owner: string
  account: string
}
export type Folder = { id: string; name: string; parent_id?: string | null }
export type Options = { spaces: Folder[]; tags: string[] }
export type Request =
  | { kind: "options" }
  | { kind: "categories"; space: string }
  | { kind: "save"; body: ConversationClip }

export async function studio<T>(link: Link, request: Request): Promise<T> {
  const { link: current } = await connection()
  if (current?.documentId !== link.documentId || current.owner !== link.owner)
    throw new Error("account_changed")
  const reply = await chrome.tabs
    .sendMessage(link.tab, { request }, { documentId: link.documentId })
    .catch(() => null)
  if (!reply || reply.error) throw new Error(reply?.error ?? "disconnected")
  return reply.value
}

export async function connection() {
  return (await chrome.storage.session.get(["link", "pending"])) as {
    link?: Link
    pending?: { chat: number; nonce: string }
  }
}
