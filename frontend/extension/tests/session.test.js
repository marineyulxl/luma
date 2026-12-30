import { expect, jest, test } from "bun:test"
import { capture } from "../entrypoints/sidepanel/session"

test("原文核对超时后，旧结果不能放行重试，核对期间换页也要拦截", async () => {
  const original = globalThis.chrome
  const tab = { id: 1, url: "https://www.doubao.com/chat/42" }
  let receive
  const sent = []
  const port = {
    onMessage: {
      addListener(fn) {
        receive = fn
      },
    },
    onDisconnect: { addListener() {} },
    postMessage(message) {
      sent.push(message)
    },
  }
  globalThis.chrome = {
    tabs: { query: async () => [tab], connect: () => port },
    scripting: { executeScript: async () => [{ documentId: "fixture" }] },
  }
  jest.useFakeTimers()
  try {
    const session = await capture(() => {})
    const first = session.check([0])
    await jest.advanceTimersByTimeAsync(0)
    const timeout = expect(first).rejects.toThrow("check_timeout")
    await jest.advanceTimersByTimeAsync(4001)
    await timeout
    const retry = session.check([1])
    await jest.advanceTimersByTimeAsync(0)
    receive({ type: "verified", checkId: sent[0].checkId })
    receive({ type: "stale", checkId: sent[1].checkId })
    await expect(retry).rejects.toThrow("stale")
    const moved = session.check([1])
    await jest.advanceTimersByTimeAsync(0)
    tab.id = 2
    receive({ type: "verified", checkId: sent[2].checkId })
    await expect(moved).rejects.toThrow("wrong_tab")
  } finally {
    jest.useRealTimers()
    globalThis.chrome = original
  }
})
