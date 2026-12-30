// Run after the WXT build. No account, network or database required.
import assert from "node:assert/strict"
import { fileURLToPath } from "node:url"
import { chromium } from "@playwright/test"

const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_BROWSER_CHANNEL || "msedge",
})
try {
  const page = await browser.newPage()
  await page.route("**/*", (route) =>
    route.fulfill({ contentType: "text/html", body: "<main></main>" }),
  )
  await page.goto("https://chatgpt.com/c/fixture")
  await page.evaluate(() => {
    window.chrome.runtime = {
      getURL: (path) => path,
      onConnect: {
        addListener: (fn) => {
          window.start = fn
        },
        removeListener: () => {},
      },
    }
  })
  const question =
    '<div data-message-author-role="user"><div class="whitespace-pre-wrap">Question</div></div>'
  const answer = '<div dir="auto"><p>Answer</p><p>Details</p></div>'
  const cases = [
    [
      `<article data-turn-key="plain">${question}<p>Answer</p><p>Details</p><div>Feedback</div></article>`,
      "unknown",
    ],
    [
      `<div data-turn-key="plain">${question}<section><div><p>Answer</p><p>Details</p></div></section></div>`,
      "unknown",
    ],
    [`<article>${question}${answer}</article>`, "unknown"],
    [
      `<article>${question}<h4>ChatGPT said:</h4>${answer}</article>`,
      "assistant",
    ],
    [
      `${question}<article><h5 class="sr-only">ChatGPT said:</h5>${answer}</article>`,
      "assistant",
    ],
    [`<div data-turn-key="pair">${question}${answer}</div>`, "unknown"],
    [
      `<article data-turn-key="pair">${question}<h4>ChatGPT 回复：</h4>${answer}</article>`,
      "assistant",
    ],
    [
      `${question}<div data-message-author-role="assistant">${answer}</div>`,
      "assistant",
    ],
    [
      `<div data-turn-key="pair">${question}<div class="markdown">${answer}</div></div>`,
      "assistant",
    ],
  ]
  for (const [markup, role] of cases) {
    await page.locator("main").evaluate((el, html) => {
      el.innerHTML = `${html}<div class="markdown">Unrelated</div><article hidden><h4>ChatGPT said:</h4><p>Hidden</p></article><div contenteditable="true">Draft</div>`
    }, markup)
    await page.addScriptTag({
      path: fileURLToPath(
        new URL("../.output/chrome-mv3/capture.js", import.meta.url),
      ),
    })
    const items = await page.evaluate(() => {
      let result
      window.start({
        name: "clip",
        sender: { url: "sidepanel.html" },
        onDisconnect: { addListener() {} },
        onMessage: { addListener() {} },
        postMessage(m) {
          result = m.snapshot.items
        },
      })
      return result
    })
    assert.deepEqual(
      items.map((m) => [m.role, m.text.replace(/\n+/g, "\n"), m.busy]),
      [
        ["user", "Question", false],
        [role, "Answer\nDetails", false],
      ],
    )
  }
  const separate = await page.evaluate(() => {
    document.querySelector("main").innerHTML =
      `<div data-message-author-role="assistant">
      <div class="markdown"><p>Before</p></div>
      <div style="border:1px solid gray;border-radius:12px"><div>Study plan</div></div>
      <div class="markdown"><p>After</p></div>
      <div role="toolbar"><button>Copy</button></div>
    </div>`
    let result
    window.start({
      name: "clip",
      sender: { url: "sidepanel.html" },
      onDisconnect: { addListener() {} },
      onMessage: { addListener() {} },
      postMessage(m) {
        result = m.snapshot.items
      },
    })
    return result[0]
  })
  assert.match(separate.text, /^Before\s+Study plan\s+After$/)
  assert.ok(separate.layout.some((span) => span[2] === "card"))
  const captured = await page.evaluate(() => {
    const main = document.querySelector("main")
    main.innerHTML = `<article data-turn-key="rich"><div data-message-author-role="user">Question</div><section>
      <h2>每日学习</h2><p>建议<strong>按计划</strong>执行</p>
      <div style="border:1px solid gray;border-radius:12px;padding:10px">
        <div style="display:flex"><input type="checkbox" checked><span>练习</span></div>
        <div style="display:flex;width:400px">
          <div style="width:100px;background:#6688bb">60m</div>
          <div style="width:200px;background:#448877">120m</div>
          <div style="width:50px;background:#9966aa">30m</div>
          <div style="width:50px;background:#cc9944">30m</div>
        </div>
      </div><ul><li>检查</li></ul><table><tbody><tr><td>结果</td></tr></tbody></table>
    </section></article>`
    let receive, latest
    window.start({
      name: "clip",
      sender: { url: "sidepanel.html" },
      onDisconnect: { addListener() {} },
      onMessage: {
        addListener(fn) {
          receive = fn
        },
      },
      postMessage(m) {
        latest = m
      },
    })
    const auto = latest.snapshot.items.at(-1)
    window.getSelection().selectAllChildren(main.querySelector("section"))
    receive({ type: "reply" })
    return [auto, latest.snapshot.items[0]]
  })
  for (const item of captured) {
    assert.match(item.html, /<h2[^>]*>每日学习<\/h2>/)
    assert.match(item.html, /background-color:\s*rgb\(68, 136, 119\)/)
    assert.doesNotMatch(item.html, /Question|<script|onclick|<input|<button/)
    const tags = item.layout.map((span) => span[2])
    for (const tag of [
      "h2",
      "strong",
      "card",
      "checked",
      "row",
      "ul",
      "li",
      "table",
      "td",
    ])
      assert.ok(tags.includes(tag), tag)
    const bars = item.layout.filter((s) => s[2] === "bar")
    assert.deepEqual(
      bars.map((s) => s[3]),
      [250, 500, 125, 125],
    )
    assert.deepEqual(
      bars.map((s) => item.text.slice(s[0], s[1])),
      ["60m", "120m", "30m", "30m"],
    )
    assert.equal(bars[1][4], "448877")
    assert.doesNotMatch(item.text, /Question/)
  }
  const checks = await page.evaluate(() => {
    const main = document.querySelector("main")
    main.innerHTML =
      '<div data-message-author-role="user">Question</div><div id="response"><p>First</p><p>Second</p></div><div contenteditable="true">Draft</div>'
    let receive, latest
    window.start({
      name: "clip",
      sender: { url: "sidepanel.html" },
      onDisconnect: { addListener() {} },
      onMessage: {
        addListener(fn) {
          receive = fn
        },
      },
      postMessage(m) {
        latest = m
      },
    })
    const initial = latest.snapshot.items.length
    const choose = (el) => {
      const range = document.createRange()
      range.selectNodeContents(el)
      const selection = window.getSelection()
      selection.removeAllRanges()
      selection.addRange(range)
      receive({ type: "reply" })
      return latest
    }
    const question = choose(main.firstElementChild).type
    const draft = choose(main.lastElementChild).type
    const response = document.querySelector("#response")
    const result = choose(response)
    window.getSelection().removeAllRanges()
    receive({ type: "verify", ids: [0] })
    const valid = latest.type
    response.textContent = "Changed"
    receive({ type: "verify", ids: [0] })
    return { initial, question, draft, result, valid, changed: latest.type }
  })
  assert.equal(checks.initial, 1)
  assert.equal(checks.question, "noReply")
  assert.equal(checks.draft, "noReply")
  assert.equal(checks.result.snapshot.items.length, 1)
  assert.equal(checks.result.snapshot.items[0].role, "assistant")
  assert.match(checks.result.snapshot.items[0].text, /^First\s+Second$/)
  assert.doesNotMatch(checks.result.structure, /First|Second|response/)
  assert.equal(checks.valid, "verified")
  assert.equal(checks.changed, "stale")
  const verification = await page.evaluate(() => {
    const main = document.querySelector("main")
    main.innerHTML = `<div data-message-author-role="assistant" data-message-id="one">
      <div class="markdown"><input type="checkbox" checked><p>Task</p></div>
    </div>`
    let receive, latest
    window.start({
      name: "clip",
      sender: { url: "sidepanel.html" },
      onDisconnect: { addListener() {} },
      onMessage: {
        addListener(fn) {
          receive = fn
        },
      },
      postMessage(m) {
        latest = m
      },
    })
    function verify() {
      receive({ type: "verify", ids: [0] })
      return latest.type
    }
    main.querySelector("p").style.color = "red"
    const style = verify()
    main.querySelector("input").checked = false
    const checklist = verify()
    main.querySelector("input").checked = true
    main.querySelector("p").textContent = "Changed task"
    const text = verify()
    history.pushState({}, "", "/c/another")
    return { style, checklist, text, navigation: verify() }
  })
  assert.deepEqual(verification, {
    style: "verified",
    checklist: "stale",
    text: "stale",
    navigation: "changed",
  })
  console.log(
    cases.length,
    "capture scenarios, manual reply and verification checks passed",
  )
} finally {
  await browser.close()
}
