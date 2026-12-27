import { defineBackground } from "wxt/utils/define-background"
import { connection, origin } from "../lib/studio"

export default defineBackground(() => {
  chrome.action.onClicked.addListener((tab) => {
    void chrome.sidePanel.open({ windowId: tab.windowId })
  })
  chrome.runtime.onMessage.addListener((msg, sender) => {
    const tab = sender.tab?.id
    if (
      !tab ||
      sender.origin !== origin ||
      sender.frameId !== 0 ||
      !sender.documentId
    )
      return
    const documentId = sender.documentId
    void (async () => {
      const { pending, link } = await connection()
      if (msg.kind === "disconnect" && link?.documentId === documentId)
        await chrome.storage.session.remove("link")
      if (!pending || pending.nonce !== msg.nonce) return
      if (msg.kind === "approved") {
        await chrome.storage.session.set({
          link: { tab, documentId, account: msg.account, owner: msg.owner },
        })
        await chrome.tabs.update(pending.chat, { active: true }).catch(() => {})
      }
      await chrome.storage.session.remove("pending")
    })()
  })
  chrome.tabs.onRemoved.addListener(async (tab) => {
    const { link } = await connection()
    if (link?.tab === tab) await chrome.storage.session.remove("link")
  })
})
