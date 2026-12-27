import { defineContentScript } from "wxt/utils/define-content-script"
import { origin } from "../lib/studio"

export default defineContentScript({
  matches: ["http://localhost/*"],
  runAt: "document_start",
  main() {
    if (location.origin !== origin) return
    // Only the tab opened by the panel may request approval. Login can redirect within the tab.
    const nonce = location.hash.match(/^#lingnao-connect-([a-f0-9-]{36})$/)?.[1]
    if (!nonce) return
    const responses = new Map<string, (response: unknown) => void>()
    let active = false
    const { port1, port2 } = new MessageChannel()
    window.addEventListener("message", function ready(e) {
      if (
        e.origin !== origin ||
        e.source !== window ||
        e.data !== "lingnao:ready"
      )
        return
      window.removeEventListener("message", ready)
      window.postMessage("lingnao:invite", origin, [port2])
    })
    port1.onmessage = ({ data }) => {
      if (data.kind === "approved" || data.kind === "disconnect") {
        active = data.kind === "approved"
        void chrome.runtime.sendMessage({ ...data, nonce })
        return
      }
      responses.get(data.id)?.(data)
    }
    chrome.runtime.onMessage.addListener(({ request }, sender, respond) => {
      if (
        !active ||
        sender.id !== chrome.runtime.id ||
        sender.url !== chrome.runtime.getURL("sidepanel.html") ||
        !request
      )
        return
      const id = crypto.randomUUID()
      const timer = setTimeout(() => {
        responses.delete(id)
        respond({ error: "retry" })
      }, 20000)
      responses.set(id, (result) => {
        clearTimeout(timer)
        responses.delete(id)
        respond(result)
      })
      port1.postMessage({ id, request })
      return true
    })
  },
})
