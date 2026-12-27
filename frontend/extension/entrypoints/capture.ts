import { defineUnlistedScript } from "wxt/utils/define-unlisted-script"
import { reselect, unchanged } from "../lib/chat"
import { extract } from "../lib/extract"
import { overlay } from "../lib/overlay"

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
    let items: ReturnType<typeof extract>["rows"][number]["item"][] = []
    const send = (message: object) => port.postMessage(message)
    function read(ids?: number[]) {
      const { site, rows } = extract()
      const next = rows.map((r) => r.item)
      view?.destroy()
      view = rows.length ? overlay(rows, send) : undefined
      send({
        type: "snapshot",
        snapshot: { ...site, page_id, items: next },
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
      if (message.type === "verify") {
        const now = extract().rows.map((r) => r.item)
        send({
          type: unchanged(items, now, message.ids) ? "verified" : "stale",
        })
      }
    })
    read()
  }
  chrome.runtime.onConnect.addListener(start)
  scope.lingnaoStop = () => chrome.runtime.onConnect.removeListener(start)
})
