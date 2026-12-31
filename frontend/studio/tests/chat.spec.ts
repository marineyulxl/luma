import { expect, type Locator, type Page, test } from "@playwright/test"
import { directoryCreator, loginForNoteTest } from "./utils/notes"

test.beforeEach(async ({ page }) => {
  await loginForNoteTest(page)
  await page.goto("/records")
  await expect(page.getByRole("link", { name: "新对话" })).toBeVisible()
})

async function expectSelection(indicator: Locator, button: Locator) {
  await expect(async () => {
    const bounds = await button.boundingBox()
    expect(bounds).not.toBeNull()
    expect(await indicator.boundingBox()).toEqual(bounds)
  }).toPass({ timeout: 2000 })
}

async function ask(page: Page, question: string) {
  const input = page.getByPlaceholder("问问灵脑…")
  await input.fill(question)
  await input.press("Enter")
}

test("新对话、工具结果、追问与切换会话", async ({ page }) => {
  const start = page.getByRole("link", { name: "新对话" })
  await start.click()
  await expect(page).toHaveURL(/\/chat$/)
  await expect(page.getByText("今天想聊什么？")).toBeVisible()
  const input = page.getByPlaceholder("问问灵脑…")
  await expect(page.locator('main img[src$="luma-logo.png"]')).toHaveCount(0)
  const height = page.viewportSize()!.height
  const startY = (await input.boundingBox())!.y
  expect(startY).toBeGreaterThan(height * 0.3)
  expect(startY).toBeLessThan(height * 0.65)
  await page.getByRole("button", { name: "示例问题" }).click()
  await page.getByRole("menuitem", { name: /查一下样例笔记/ }).click()
  await expect(input).toHaveValue(/查一下样例笔记/)
  await expect(input).toBeFocused()
  await page.getByRole("button", { name: "发送", exact: true }).click()
  await expect(page.getByText("已找到样例笔记")).toBeVisible()
  await expect(page.locator(".chat-markdown strong")).toHaveText("青竹书屋")
  await expect(page.getByText("查询中")).toHaveCount(0)
  await expect(page.getByText("输入 11 · 输出 3 · 共 14 Token")).toBeVisible()
  expect((await input.boundingBox())!.y).toBeGreaterThan(height * 0.75)
  await expect(page.getByText("今天想聊什么？")).toHaveCount(0)
  await ask(page, "再查一次")
  await expect(page.getByText(/历史 1 轮/)).toBeVisible()
  await page.locator("main").getByText("再查一次", { exact: true }).hover()
  await expect(page.getByRole("button", { name: "复制问题" }).last()).toHaveCSS(
    "opacity",
    "1",
  )
  await start.click()
  await expect(page.getByText("今天想聊什么？")).toBeVisible()
  await ask(page, "另一个问题")
  await expect(page.getByText(/历史 0 轮/)).toBeVisible()
  await page
    .getByRole("navigation", { name: "对话记录" })
    .getByRole("button", { name: /查一下样例笔记/ })
    .click()
  await expect(page.getByText("再查一次")).toBeVisible()
  await ask(page, "继续")
  await expect(page.getByText(/历史 2 轮/)).toBeVisible()
})

test("停止和失败不进入历史，手机抽屉可重开对话", async ({ page }) => {
  await page.goto("/chat")
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.getByText("今天想聊什么？")).toBeVisible()
  const input = page.getByPlaceholder("问问灵脑…")
  await input.fill("我的草稿")
  await page.getByRole("button", { name: "示例问题" }).click()
  await page.getByRole("menuitem", { name: /大模型的 Token/ }).click()
  await expect(input).toHaveValue(/^我的草稿\n用一个/)
  await expect(page.getByText("今天想聊什么？")).toBeVisible()
  await expect(page.getByRole("menu")).toHaveCount(0)
  await expect(input).toBeFocused()
  await ask(page, "停止测试")
  await expect(page.getByText("查询中")).toBeVisible()
  await page.getByRole("button", { name: "停止生成" }).click()
  await expect(page.getByText("已停止生成")).toBeVisible()
  await ask(page, "失败测试")
  await expect(page.getByText("样例服务繁忙")).toBeVisible()
  await ask(page, "正常提问")
  await expect(page.getByText(/历史 0 轮/)).toBeVisible()
  await page.getByRole("button", { name: "新对话" }).click()
  await page.getByRole("button", { name: "展开或收起目录" }).click()
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "停止测试" })
    .click()
  await expect(page.getByText("正常提问")).toBeVisible()
  await page.reload()
  await expect(page.getByText("正常提问")).toBeVisible()
  await expect(page.getByText("已停止生成")).toBeVisible()
  await ask(page, "重新打开后追问")
  await expect(page.getByText(/历史 1 轮/)).toBeVisible()
})

test("缺少密钥可重试，断流不当作完成", async ({ page }) => {
  await page.goto("/chat")
  const endpoint = "**/api/v1/ai/chat/stream"
  await page.route(
    endpoint,
    (route) =>
      route.fulfill({
        status: 503,
        json: { code: "ai_unavailable", message: "请配置 DEEPSEEK_API_KEY" },
      }),
    { times: 1 },
  )
  await ask(page, "首次提问")
  await expect(page.getByRole("alert")).toContainText("DEEPSEEK_API_KEY")
  await page.getByRole("button", { name: "重新生成" }).click()
  await expect(page.getByText(/历史 0 轮/)).toBeVisible()
  await page.route(
    endpoint,
    (route) =>
      route.fulfill({
        contentType: "text/event-stream",
        body: [
          { type: "text-start", id: "a" },
          { type: "text-delta", id: "a", delta: "中途断开" },
        ]
          .map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`)
          .join(""),
      }),
    { times: 1 },
  )
  await ask(page, "第二次提问")
  await expect(page.getByText("中途断开")).toBeVisible()
  await expect(page.getByRole("alert")).toContainText("回答未完成")
  await ask(page, "第三次提问")
  await expect(page.getByText(/历史 1 轮/)).toBeVisible()
})

test("切到新对话时保存笔记，只发送最近六轮问答", async ({ page }) => {
  await page.getByRole("link", { name: "新建笔记", exact: true }).click()
  const note = "私有笔记不会自动发给模型"
  await page.locator(".tiptap").fill(note)
  const saved = page.waitForResponse(
    (r) =>
      r.url().endsWith("/contents") &&
      r.request().method() === "POST" &&
      r.ok(),
  )
  await page.getByRole("link", { name: "新对话" }).click()
  const { id } = await (await saved).json()
  await expect(page).toHaveURL(/\/chat$/)
  await expect(page.getByPlaceholder("问问灵脑…")).toBeVisible()
  for (let i = 0; i < 8; i++) {
    const request = page.waitForRequest("**/api/v1/ai/chat/stream")
    await ask(page, `问题 ${i}`)
    const body = (await request).postDataJSON()
    expect(JSON.stringify(body)).not.toContain(note)
    expect(body.messages).toHaveLength(Math.min(i, 6) * 2 + 1)
    expect(body.messages[0].content[0].text).toBe(`问题 ${Math.max(0, i - 6)}`)
    await expect(page.getByText(/共 14 Token/)).toHaveCount(i + 1)
  }
  await page.goBack()
  await expect(page).toHaveURL(`/n/${id}`)
  await expect(page.locator(".tiptap")).toHaveText(note)
  await page.goForward()
  await expect(page.getByText(/共 14 Token/)).toHaveCount(8)
})

test("英文界面刷新令牌后由用户重试，缺失用量不显示零", async ({ page }) => {
  await page.evaluate(() => localStorage.setItem("luma-ui-theme", "dark"))
  await page.reload()
  await page.getByRole("button", { name: "EN", exact: true }).click()
  await page.getByRole("link", { name: "New chat" }).click()
  const endpoint = "**/api/v1/ai/chat/stream"
  await page.route(
    endpoint,
    (route) => route.fulfill({ status: 401, json: {} }),
    { times: 1 },
  )
  const input = page.getByPlaceholder("Ask Luma…")
  await expect(input).toBeVisible()
  await input.fill("Sample")
  await input.press("Enter")
  await expect(page.getByRole("alert")).toContainText("Session refreshed")
  await page.route(
    endpoint,
    (route) =>
      route.fulfill({
        contentType: "text/event-stream",
        body: `${[
          { type: "text-start", id: "a" },
          { type: "text-delta", id: "a", delta: "Sample reply" },
          { type: "text-end", id: "a" },
          {
            type: "data-usage",
            data: { input: null, output: null, total: null },
          },
          { type: "finish", finishReason: "stop" },
        ]
          .map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`)
          .join("")}data: [DONE]\n\n`,
      }),
    { times: 1 },
  )
  await page.getByRole("button", { name: "Regenerate" }).click()
  await expect(page.getByText("— in · — out · — tokens total")).toBeVisible()
})

test("主页和对话共用左栏，右侧没有独立的历史中栏", async ({ page }) => {
  const home = page.getByRole("button", { name: "主页", exact: true })
  const chats = page.getByRole("button", { name: "对话", exact: true })
  await expect(home).toHaveAttribute("aria-pressed", "true")
  await chats.click()
  await expect(chats).toHaveAttribute("aria-pressed", "true")
  const indicator = page.locator(".workspace-indicator")
  await expect(indicator).toHaveCSS("background-color", "rgb(231, 231, 231)")
  await expectSelection(indicator, chats)
  const newChat = page.getByRole("link", { name: "新对话" })
  await expect(newChat).toHaveCSS("height", "30px")
  await expect(newChat).toHaveCSS("padding-block", "5px")
  const logo = page.locator('[data-sidebar="header"] img')
  expect((await logo.boundingBox())!.y).toBeGreaterThanOrEqual(24)
  const history = page.getByRole("navigation", { name: "对话记录" })
  await expect(history).toBeVisible()
  await expect(
    page.getByRole("link", { name: "新建笔记", exact: true }),
  ).toHaveCount(0)
  await expect(page.locator("main aside")).toHaveCount(0)
  expect((await history.boundingBox())!.x).toBeLessThan(40)
  await newChat.click()
  await expect(page.getByText("今天想聊什么？")).toBeVisible()
  await ask(page, "今天看什么书？")
  const row = history.getByRole("button", { name: "今天看什么书？" })
  await expect(row).toHaveCSS("height", "30px")
  await expect(row).toHaveCSS("border-radius", "10px")
  await expect(row).toHaveCSS("padding-block", "5px")
  await home.click()
  await expect(
    page.getByRole("link", { name: "新建笔记", exact: true }),
  ).toBeVisible()
  await expect(history).toHaveCount(0)
  await chats.click()
  await expect(page.locator(".chat-markdown strong")).toHaveText("青竹书屋")
})

test("引用只发本轮，取消保留草稿，切回会话后跳过引用问答", async ({ page }) => {
  const create = await directoryCreator(page)
  const title = `引用测试笔记 ${crypto.randomUUID().slice(0, 8)}`
  const text = "预览可见的练习段落"
  const id = await create("contents", {
    title,
    body: {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text }] }],
    },
  })
  await page.goto("/chat")
  await page.setViewportSize({ width: 390, height: 844 })
  await ask(page, "普通历史")
  await expect(page.getByText(/共 14 Token/)).toBeVisible()
  const requests: string[] = []
  const writes: string[] = []
  page.on("request", (r) => {
    if (r.url().endsWith("/messages")) writes.push(r.postData()!)
    if (r.url().endsWith("/ai/chat/stream")) requests.push(r.postData()!)
  })
  const input = page.getByPlaceholder("问问灵脑…")
  await input.fill("帮我概括")
  const preview = async () => {
    await page.getByRole("button", { name: "引用笔记", exact: true }).click()
    await page.getByRole("button", { name: title }).click()
    await expect(page.getByText(text, { exact: true })).toBeVisible()
    await expect(page.getByText(/DeepSeek（test-model）/)).toBeVisible()
  }
  await preview()
  await page.getByRole("button", { name: "取消", exact: true }).click()
  await expect(input).toHaveValue("帮我概括")
  await preview()
  expect(requests).toHaveLength(0)
  await page.getByRole("button", { name: "确认并发送" }).click()
  await expect(page.getByText(`本轮引用 · ${title}`)).toBeVisible()
  await expect(page.getByText(/共 14 Token/)).toHaveCount(2)
  await expect(page.getByRole("button", { name: "重新生成" })).toHaveCount(0)
  expect(JSON.parse(requests[0]).note).toEqual({
    note_id: id,
    confirmed: true,
    version: 1,
    model: "test-model",
    provider: "DeepSeek",
  })
  expect(JSON.parse(requests[0]).messages).toHaveLength(1)
  expect(requests[0]).not.toContain(text)
  await expect(page.getByText("正在保存对话…")).toHaveCount(0)
  const payloads = writes.join("\n")
  expect(payloads).toContain(title)
  expect(payloads).not.toContain(text)
  expect(payloads).not.toContain(id)
  expect(payloads).not.toContain("confirmed")
  await page.getByRole("button", { name: "新对话" }).click()
  await page.getByRole("button", { name: "展开或收起目录" }).click()
  await page
    .getByRole("navigation", { name: "对话记录" })
    .getByRole("button", { name: "普通历史" })
    .click()
  await expect(page.getByText(`本轮引用 · ${title}`)).toBeVisible()
  await page.reload()
  await expect(page.getByText(`本轮引用 · ${title}`)).toBeVisible()
  await ask(page, "普通追问")
  await expect(page.getByText(/共 14 Token/)).toHaveCount(3)
  expect(requests).toHaveLength(2)
  expect(JSON.parse(requests[1]).messages).toHaveLength(3)
  expect(requests[1]).not.toContain("帮我概括")
  expect(requests[1]).not.toContain(id)
})

test("刷新恢复重新生成后的回答和用量，连续新建不产生空会话", async ({
  page,
}) => {
  const newChat = page.getByRole("link", { name: "新对话" })
  await newChat.click()
  const history = page.getByRole("navigation", { name: "对话记录" })
  await expect(page.getByText("今天想聊什么？")).toBeVisible()
  const count = await history.getByRole("button").count()
  await newChat.click()
  await expect(history.getByRole("button")).toHaveCount(count)
  const title = "保存后继续学习"
  await ask(page, title)
  await expect(page.getByText(/共 14 Token/)).toBeVisible()
  await page.getByRole("button", { name: "重新生成" }).click()
  await expect(page.getByText(/共 14 Token/)).toBeVisible()
  await expect(page.getByText("正在保存对话…")).toHaveCount(0)
  await expect(history.getByRole("button")).toHaveCount(count + 1)
  await page.reload()
  await expect(page.getByText(/共 14 Token/)).toHaveCount(1)
  await expect(page.getByText("已找到样例笔记")).toBeVisible()
  await expect(history.getByRole("button", { name: title })).toHaveAttribute(
    "aria-current",
    "page",
  )
  await ask(page, "继续学习")
  await expect(page.getByText(/历史 1 轮/)).toBeVisible()
})

test("历史保存失败时可单独重试，不重复请求模型", async ({ page }) => {
  await page.goto("/chat")
  let calls = 0
  page.on("request", (r) => {
    if (r.url().endsWith("/ai/chat/stream")) calls++
  })
  const endpoint = "**/ai/chat/threads/*/messages"
  await page.route(endpoint, (route) =>
    route.fulfill({ status: 503, json: {} }),
  )
  await ask(page, "断网后重试保存")
  await expect(page.getByText(/共 14 Token/)).toBeVisible()
  await expect(page.getByRole("alert")).toContainText("对话未保存")
  await page.unroute(endpoint)
  await page.getByRole("button", { name: "重试", exact: true }).click()
  await expect(page.getByText("正在保存对话…")).toHaveCount(0)
  await page.reload()
  await expect(page.getByText(/共 14 Token/)).toBeVisible()
  expect(calls).toBe(1)
})

test("重新登录可恢复会话，历史加载失败能重试", async ({ page }) => {
  await page.getByRole("link", { name: "新对话" }).click()
  const title = "跨登录保存的对话"
  await ask(page, title)
  await expect(page.getByText(/共 14 Token/)).toBeVisible()
  await expect(page.getByText("正在保存对话…")).toHaveCount(0)
  await page.getByTestId("user-menu").click()
  await page.getByRole("menuitem", { name: "退出登录" }).click()
  await expect(page).toHaveURL("/login")
  await loginForNoteTest(page)
  await page.goto("/chat")
  await page.route(
    "**/ai/chat/threads/*",
    (r) => r.fulfill({ status: 503, json: {} }),
    { times: 1 },
  )
  await page.getByRole("button", { name: title }).click()
  await expect(page.getByRole("alert")).toContainText("对话记录加载失败")
  await expect(page.getByPlaceholder("问问灵脑…")).toHaveCount(0)
  await page.getByRole("button", { name: "重试", exact: true }).click()
  await expect(page.getByText(/共 14 Token/)).toBeVisible()
})

test("另一标签页先写入时，旧页面提示冲突且可恢复最新记录", async ({ page }) => {
  const title = "多标签页并发"
  await page.goto("/chat")
  await ask(page, title)
  await expect(page.getByText(/共 14 Token/)).toBeVisible()
  await expect(page.getByText("正在保存对话…")).toHaveCount(0)
  const other = await page.context().newPage()
  await other.goto("/chat")
  await other.getByRole("button", { name: title }).click()
  await expect(other.getByText(/共 14 Token/)).toBeVisible()
  await ask(page, "先保存的问题")
  await expect(page.getByText(/共 14 Token/)).toHaveCount(2)
  await expect(page.getByText("正在保存对话…")).toHaveCount(0)
  await ask(other, "不能覆盖")
  await expect(other.getByText(/共 14 Token/)).toHaveCount(2)
  await expect(other.getByRole("alert")).toContainText("其他页面已更新对话")
  await other.getByRole("button", { name: "重新加载" }).click()
  await expect(other.getByText("先保存的问题")).toBeVisible()
  await expect(other.getByText("不能覆盖")).toHaveCount(0)
  await other.close()
})

test("快速切回主页时定位选中块，减少动态效果时立即切换", async ({ page }) => {
  const home = page.getByRole("button", { name: "主页", exact: true })
  const chats = page.getByRole("button", { name: "对话", exact: true })
  const indicator = page.locator(".workspace-indicator")
  const initial = await home.boundingBox()
  const search = page.getByRole("button", { name: "搜索记录" })
  const searchBox = await search.boundingBox()
  await expect(indicator).toHaveCSS("transition-duration", "0.22s")
  await expect(page.getByRole("main")).toHaveCSS(
    "view-transition-name",
    "workspace-page",
  )
  await expect(page.locator('[data-sidebar="content"]')).toHaveCSS(
    "view-transition-name",
    "workspace-list",
  )
  await chats.press("Enter")
  await expect(chats).toHaveAttribute("aria-pressed", "true")
  await home.press("Enter")
  await expect(home).toHaveAttribute("aria-pressed", "true")
  await expect.poll(() => indicator.boundingBox()).toEqual(initial)
  expect(await search.boundingBox()).toEqual(searchBox)
  await page.emulateMedia({ reducedMotion: "reduce" })
  await chats.click()
  await expect(chats).toHaveAttribute("aria-pressed", "true")
  await expect(indicator).toHaveCSS("transition-duration", "0s")
  expect(await indicator.boundingBox()).toEqual(await chats.boundingBox())
  await expect(page.locator('[data-sidebar="content"]')).toHaveCSS(
    "view-transition-name",
    "none",
  )
})

test("折叠左栏和手机抽屉切换视图时选中块跟随按钮", async ({ page }) => {
  await page.getByRole("button", { name: "收起侧栏" }).click()
  const indicator = page.locator(".workspace-indicator")
  const chats = page.getByRole("button", { name: "对话", exact: true })
  await chats.click()
  await expect(chats).toHaveAttribute("aria-pressed", "true")
  await expectSelection(indicator, chats)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole("button", { name: "展开或收起目录" }).click()
  const home = page.getByRole("button", { name: "主页", exact: true })
  await home.click()
  await expect(home).toHaveAttribute("aria-pressed", "true")
  await expect(
    page.getByRole("link", { name: "新建笔记", exact: true }),
  ).toBeVisible()
  await expectSelection(indicator, home)
})
