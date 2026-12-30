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

type Response = { type: "verified" | "stale"; checkId: number }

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
  let checkId = 0
  let verify:
    | ((result: Response["type"] | "changed" | "check_timeout") => void)
    | undefined
  port.onMessage.addListener((event: Event | Response) => {
    if ("checkId" in event) {
      if (event.checkId === checkId) verify?.(event.type)
      return
    }
    if (event.type === "changed") verify?.("changed")
    receive(event)
  })
  port.onDisconnect.addListener(() => {
    if (disconnected) return
    disconnected = true
    verify?.("changed")
    receive({ type: "changed" })
  })
  async function requireSourceTab() {
    const current = await currentTab()
    if (disconnected) throw Error("changed")
    if (tab.id !== current.id) throw Error("wrong_tab")
  }
  return {
    close: () => {
      disconnected = true
      port.disconnect()
    },
    reply: () => port.postMessage({ type: "reply" }),
    async read(ids: number[]) {
      await requireSourceTab()
      port.postMessage({ type: "read", ids })
    },
    update: (ids: number[], locked: boolean) =>
      !disconnected && port.postMessage({ type: "update", ids, locked }),
    async check(ids: number[]) {
      await requireSourceTab()
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => verify?.("check_timeout"), 4000)
        verify = (result) => {
          clearTimeout(timeout)
          verify = undefined
          if (result === "verified") resolve()
          else reject(Error(result))
        }
        checkId++
        port.postMessage({ type: "verify", ids, checkId })
      })
      await requireSourceTab()
    },
  }
}
