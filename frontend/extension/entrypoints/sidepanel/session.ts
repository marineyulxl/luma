import { type Snapshot, source } from "../../lib/chat"
import { origin } from "../../lib/studio"

export async function currentTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (!tab?.id) throw Error("permission")
  return { id: tab.id, url: tab.url }
}

export async function connect() {
  const chat = await currentTab()
  const nonce = crypto.randomUUID()
  await chrome.storage.session.set({ pending: { nonce, chat: chat.id } })
  await chrome.tabs.create({
    url: `${origin}/records#lingnao-connect-${nonce}`,
  })
}

type Event =
  | { type: "snapshot"; snapshot: Snapshot; ids?: number[]; structure?: string }
  | { type: "noReply" }
  | { type: "toggle"; index: number }
  | { type: "all"; checked: boolean; ids: number[] }
  | { type: "exit" }
  | { type: "changed" }
  | { type: "stale" }
  | { type: "verified" }

export async function capture(receive: (event: Event) => void) {
  const tab = await currentTab()
  if (!tab.url) throw Error("permission")
  if (!source(new URL(tab.url))) throw Error("unsupported")
  const [{ documentId } = {}] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    files: ["capture.js"],
  })
  if (!documentId) throw Error("permission")
  const port = chrome.tabs.connect(tab.id, { name: "clip", documentId })
  let disconnected = false
  let verify: ((valid: boolean) => void) | undefined
  port.onMessage.addListener((event: Event) => {
    if (
      event.type === "verified" ||
      event.type === "changed" ||
      event.type === "stale"
    )
      verify?.(event.type === "verified")
    receive(event)
  })
  port.onDisconnect.addListener(() => {
    disconnected = true
    verify?.(false)
    receive({ type: "changed" })
  })
  return {
    close: () => {
      disconnected = true
      port.disconnect()
    },
    reply: () => port.postMessage({ type: "reply" }),
    read: (ids: number[]) => port.postMessage({ type: "read", ids }),
    update: (ids: number[], locked: boolean) =>
      !disconnected && port.postMessage({ type: "update", ids, locked }),
    async check(ids: number[]) {
      if (disconnected || tab.id !== (await currentTab()).id) return false
      return new Promise<boolean>((resolve) => {
        const timeout = setTimeout(() => resolve(false), 4000)
        verify = (valid) => {
          clearTimeout(timeout)
          resolve(valid)
        }
        port.postMessage({ type: "verify", ids })
      })
    },
  }
}
