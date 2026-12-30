import { defineUnlistedScript } from "wxt/utils/define-unlisted-script"
import { reselect, type SourceItem, source, unchanged } from "../lib/chat"
import { extract } from "../lib/extract"
import { overlay } from "../lib/overlay"
import { selectedReply } from "../lib/reply"

export default defineUnlistedScript(() => {
  const scope = globalThis as typeof globalThis & {
    lingnaoPage?: string
    lingnaoStop?: () => void
  }
  scope.lingnaoStop?.()
  scope.lingnaoPage ??= crypto.randomUUID()
  const page_id = scope.lingnaoPage
  function start(port: chrome.runtime.Port) {
    if (
      port.name !== "clip" ||
      port.sender?.url !== chrome.runtime.getURL("sidepanel.html")
    )
      return
    chrome.runtime.onConnect.removeListener(start)
    const path = location.pathname
    let view: ReturnType<typeof overlay> | undefined
    let items: SourceItem[] = []
    const send = (message: object) => port.postMessage(message)
    let manual: ReturnType<typeof selectedReply>
    function read(ids?: number[]) {
      manual = undefined
      const { site, rows } = extract()
      const next = rows.map((r) => r.item)
      view?.destroy()
      view = rows.length ? overlay(rows, send) : undefined
      send({
        type: "snapshot",
        snapshot: {
          ...site,
          page_id,
          items: next.map(({ checklist: _, ...item }) => item),
        },
        ids: ids && reselect(items, next, ids),
      })
      items = next
    }
    const watch = setInterval(() => {
      if (path !== location.pathname) {
        port.disconnect()
        stop()
      }
    }, 500)
    function stop() {
      clearInterval(watch)
      view?.destroy()
    }
    scope.lingnaoStop = () => {
      stop()
      port.disconnect()
    }
    port.onDisconnect.addListener(stop)
    port.onMessage.addListener((message) => {
      if (location.pathname !== path) {
        send({ type: "changed" })
        return
      }
      if (message.type === "update") view?.update(message.ids, message.locked)
      if (message.type === "read") read(message.ids)
      if (message.type === "reply" && location.hostname === "chatgpt.com") {
        const reply = selectedReply()
        if (!reply) {
          send({ type: "noReply" })
          return
        }
        const site = source(new URL(location.href))
        manual = reply
        items = [reply.item]
        view?.destroy()
        view = undefined
        send({
          type: "snapshot",
          snapshot: { ...site, page_id, items },
          ids: [0],
          structure: reply.structure,
        })
      }
      if (message.type === "verify") {
        const valid = manual
          ? manual.valid() && message.ids.length === 1 && message.ids[0] === 0
          : unchanged(
              items,
              extract("verify").rows.map((r) => r.item),
              message.ids,
            )
        send({ type: valid ? "verified" : "stale", checkId: message.checkId })
      }
    })
    read()
  }
  chrome.runtime.onConnect.addListener(start)
  scope.lingnaoStop = () => chrome.runtime.onConnect.removeListener(start)
})
