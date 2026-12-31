/// <reference lib="es2021.weakref" />
import type { Locator, Page } from "@playwright/test"
import { expect, test } from "./fixtures"
import { directoryCreator, loginForNoteTest } from "./utils/notes"

test.use({ authenticated: false })

const api = process.env.VITE_API_URL

async function openNewNote(page: Page) {
  await page.goto("/records")
  await page.getByRole("link", { name: "新建笔记", exact: true }).click()
}

test("从默认入口浏览列表时不加载编辑器，打开笔记时并行读取正文", async ({
  page,
}) => {
  const headers = await loginForNoteTest(page)
  const title = "按需加载验收"
  const response = await page.request.post(`${api}/api/v1/contents`, {
    headers,
    data: { request_id: crypto.randomUUID(), title },
  })
  expect(response.ok()).toBeTruthy()
  const { id } = await response.json()

  // Hold the Vite module so that a sequential detail request would stall.
  let requests = 0
  let release = () => {}
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route(
    "**/src/components/editor/NoteEditor.tsx*",
    async (route) => {
      requests++
      await gate
      await route.continue()
    },
  )
  const link = page.getByRole("link", { name: title, exact: true })
  try {
    await page.goto("/")
    await expect(link).toBeVisible()
    await expect(link).toHaveAttribute("href", `/n/${id}`)
    expect(requests).toBe(0)

    const detail = page.waitForResponse(`**/api/v1/contents/${id}`)
    await link.click()
    expect((await detail).ok()).toBeTruthy()
    await expect(
      page.getByRole("status").filter({ hasText: "加载中……" }),
    ).toBeVisible()
    expect(requests).toBe(1)
  } finally {
    release()
  }
  await expect(page.getByRole("textbox", { name: "标题" })).toHaveText(title)
  await page.getByRole("link", { name: "新建笔记", exact: true }).click()
  await expect(page.locator(".tiptap")).toBeEditable()
  await expect(page.getByRole("textbox", { name: "标题" })).toBeEmpty()
  expect(requests).toBe(1)
})

type EditorElement = HTMLElement & { editor: import("@tiptap/react").Editor }

function countMarkdownRules(page: Page) {
  return page.evaluate(
    () =>
      document.querySelector<EditorElement>(".tiptap")?.editor.markdown
        ?.instance.defaults.extensions?.block?.length,
  )
}

async function trackEditor(page: Page) {
  // Keep only a weak reference in the page. A reload must not pass this check.
  const ref = await page.evaluateHandle(() => {
    const dom = document.querySelector<EditorElement>(".tiptap")
    if (!dom?.editor) throw new Error("未加载编辑器")
    return new WeakRef(dom.editor)
  })
  return {
    rules: await countMarkdownRules(page),
    async expectReleased() {
      try {
        await expect
          .poll(async () => {
            await page.requestGC()
            return ref.evaluate((value) => !value.deref())
          })
          .toBe(true)
      } finally {
        await ref.dispose()
      }
    },
  }
}

test("反复切换笔记后旧编辑器可回收，Markdown 解析规则不累积", async ({
  page,
}) => {
  const create = await directoryCreator(page)
  const titles = ["回收验证甲", "回收验证乙"]
  await create("contents", {
    title: titles[0],
    body: {
      type: "doc",
      content: [
        { type: "codeBlock", content: [{ type: "text", text: "sample" }] },
      ],
    },
  })
  await create("contents", { title: titles[1] })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("/records")
  const open = async (title: string) => {
    await page.locator(".note-row").filter({ hasText: title }).click()
    await expect(
      page.getByRole("textbox", { name: "标题", exact: true }),
    ).toHaveText(title)
    await expect(page.locator(".tiptap")).toBeEditable()
  }
  await open(titles[0])
  await expect(page.locator(".note-code-bar")).toBeVisible()
  const initial = await trackEditor(page)
  for (const title of [titles[1], titles[0], titles[1]]) await open(title)
  expect(initial.rules).toBeGreaterThan(0)
  expect(await countMarkdownRules(page)).toBe(initial.rules)
  await initial.expectReleased()
})

test("只有路径参数能指定已保存笔记，查询参数不能把草稿变为已有笔记", async ({
  page,
}) => {
  const create = await directoryCreator(page)
  const rootFolder = await create("folders", { name: "路由测试文件夹" })
  const id = await create("contents", {
    title: "只按路径打开",
    folder_id: rootFolder,
  })
  const reads: string[] = []
  page.on("request", (request) => {
    if (request.url().endsWith(`/contents/${id}`)) reads.push(request.url())
  })
  await page.goto(
    `/?note=${id}&space=${rootFolder}&draft=${crypto.randomUUID()}`,
  )
  await expect(page.locator(".tiptap")).toBeEditable({ timeout: 3000 })
  await expect(
    page.getByRole("textbox", { name: "标题", exact: true }),
  ).toBeEmpty()
  expect(reads).toEqual([])
  await page.goto(`/n/${id}?note=${crypto.randomUUID()}`)
  await expect(
    page.getByRole("textbox", { name: "标题", exact: true }),
  ).toHaveText("只按路径打开")
})

test("文件夹笔记自动保存，刷新后从目录重新打开", async ({ page }) => {
  const headers = await loginForNoteTest(page)
  const rootFolder = await page.request.post(`${api}/api/v1/folders`, {
    headers,
    data: { request_id: crypto.randomUUID(), name: "保存验收根文件夹" },
  })
  expect(rootFolder.ok()).toBeTruthy()
  const sid = (await rootFolder.json()).id
  const childFolder = await page.request.post(`${api}/api/v1/folders`, {
    headers,
    data: {
      request_id: crypto.randomUUID(),
      name: "保存验收子文件夹",
      parent_id: sid,
    },
  })
  expect(childFolder.ok()).toBeTruthy()
  const cid = (await childFolder.json()).id
  await page.goto(`/f/${cid}`)
  await expect(
    page.getByRole("heading", { name: "保存验收子文件夹" }),
  ).toBeVisible()
  await page.goto("/")
  await expect(
    page.getByRole("heading", { name: "保存验收子文件夹" }),
  ).toBeVisible()
  await page.getByRole("main").getByRole("link", { name: "新建笔记" }).click()
  const title = page.locator('[data-placeholder][role="textbox"]')
  const body = page.locator(".tiptap")
  await title.fill("文件夹格式验收")
  await body.fill("## 章节标题")
  await body.press("Space")
  // Use supported Markdown input rules through actual keyboard events.
  await body.fill("")
  await body.pressSequentially("## ")
  await body.pressSequentially("章节标题")
  await body.press("Enter")
  await body.press("ControlOrMeta+b")
  await body.pressSequentially("加粗正文")
  await body.press("ControlOrMeta+b")
  await body.press("Enter")
  await body.pressSequentially("- 列表项目")
  await expect(body.locator("h2")).toHaveText("章节标题")
  await expect(body.locator("strong")).toHaveText("加粗正文")
  await expect(body.locator("li")).toContainText("列表项目")
  await expect(
    page.getByRole("status").filter({ hasText: /^已保存$/ }),
  ).toBeVisible()
  await expect(title).toHaveAttribute("contenteditable", "plaintext-only")
  await expect(body).toHaveAttribute("contenteditable", "true")
  await expect(
    page.getByRole("button", { name: "保存", exact: true }),
  ).toHaveCount(0)
  const header = page.locator('[data-slot="sidebar-inset"] > header')
  await expect(
    header.getByRole("navigation", { name: "目录路径" }),
  ).toContainText("保存验收子文件夹")
  const savedAt = await header.locator("time").getAttribute("datetime")
  expect(savedAt).toBeTruthy()
  await page.goto("/")
  await expect(page).toHaveURL(/\/n\/[0-9a-f-]{36}$/)
  await expect(title).toHaveText("文件夹格式验收")
  await expect(body.locator("h2")).toHaveText("章节标题")
  await page.goto(`/f/${cid}`)
  await expect(
    page.getByRole("heading", { name: "保存验收子文件夹" }),
  ).toBeVisible()
  await page.reload()
  await page.getByRole("link", { name: "文件夹格式验收", exact: true }).click()
  await expect(
    header.getByRole("link", { name: "保存验收根文件夹", exact: true }),
  ).toBeVisible()
  await expect(
    header.getByRole("link", { name: "保存验收子文件夹", exact: true }),
  ).toBeVisible()
  await expect(header.locator('[aria-current="page"]')).toHaveText(
    "文件夹格式验收",
  )
  await expect(header.locator("time")).toHaveAttribute("datetime", savedAt!)
  await expect(title).toHaveText("文件夹格式验收")
  await expect(body.locator("h2")).toHaveText("章节标题")
  await expect(body.locator("strong")).toHaveText("加粗正文")
  await expect(body.locator("li")).toContainText("列表项目")
  await title.fill("继续编辑")
  await page.keyboard.press("Control+s")
  await expect(
    page.getByRole("status").filter({ hasText: /^已保存$/ }),
  ).toBeVisible()
  await page.reload()
  await expect(title).toHaveText("继续编辑")
})

test("上次的笔记不可访问时回到全部记录，新建仍打开空白编辑器", async ({
  page,
}) => {
  const headers = await loginForNoteTest(page)
  const response = await page.request.post(`${api}/api/v1/contents`, {
    headers,
    data: { request_id: crypto.randomUUID(), title: "曾打开的笔记" },
  })
  expect(response.ok()).toBeTruthy()
  const { id } = await response.json()
  const title = page.getByRole("textbox", { name: "标题" })
  const endpoint = `**/api/v1/contents/${id}`
  for (const status of [403, 404]) {
    await page.goto(`/n/${id}`)
    await expect(title).toHaveText("曾打开的笔记")
    let reads = 0
    await page.route(endpoint, (route) => {
      reads++
      return route.fulfill({
        status,
        json: { code: status === 403 ? "forbidden" : "not_found" },
      })
    })
    await page.goto("/")
    await expect(page.getByRole("heading", { name: "全部记录" })).toBeVisible()
    expect(reads).toBe(1)
    await page.unroute(endpoint)
  }
  const newNote = page.getByRole("link", { name: "新建笔记", exact: true })
  await newNote.click()
  await expect(title).toBeEmpty()
  const previousDraftUrl = page.url()
  await newNote.click()
  await expect(page).not.toHaveURL(previousDraftUrl)
  await expect(title).toBeEmpty()
})

test("新笔记切换页面时保存，后退和直接打开链接都回到同一篇", async ({
  page,
}) => {
  await loginForNoteTest(page)
  await openNewNote(page)
  const body = page.locator(".tiptap")
  const text = "离开草稿后也能直接打开"
  const created = page.waitForResponse(
    (response) =>
      response.url().endsWith("/contents") &&
      response.request().method() === "POST" &&
      response.ok(),
  )
  await body.fill(text)
  await page.getByRole("link", { name: "全部记录", exact: true }).click()
  const { id } = await (await created).json()
  await expect(page).toHaveURL("/records")
  await page.goBack()
  await expect(page).toHaveURL(`/n/${id}`)
  await expect(body).toHaveText(text)
  await page.goForward()
  await expect(page).toHaveURL("/records")
  await page.goto(`/n/${id}`)
  await expect(body).toHaveText(text)
})

test("无归属笔记从全部记录重开，失败重试保留草稿和修改时间", async ({
  page,
}) => {
  await loginForNoteTest(page)
  await openNewNote(page)
  const header = page.locator('[data-slot="sidebar-inset"] > header')
  const time = header.locator("time")
  const title = page.locator('[data-placeholder][role="textbox"]')
  const body = page.locator(".tiptap")
  await expect(time).toHaveCount(0)

  const created = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith("/contents") &&
      response.request().method() === "POST" &&
      response.status() === 201,
  )
  await title.fill("无归属笔记验收")
  await body.fill("自动保存的正文")
  const initial = await (await created).json()
  await expect(page).toHaveURL(`/n/${initial.id}`)
  expect(initial).toMatchObject({ folder_id: null })
  await expect(time).toHaveAttribute("datetime", initial.updated_at)
  await page.goto("/records")
  await page.reload()
  await page.getByRole("link", { name: initial.title, exact: true }).click()
  await expect(title).toHaveText(initial.title)
  await expect(body).toHaveText("自动保存的正文")
  await expect(time).toHaveAttribute("datetime", initial.updated_at)
  await expect(
    header.getByRole("navigation", { name: "目录路径" }),
  ).toHaveCount(0)

  await page.keyboard.press("Control+s")
  await expect(header.getByRole("status")).toHaveText("已是最新")
  await expect(time).toHaveAttribute("datetime", initial.updated_at)

  const endpoint = `**/api/v1/contents/${initial.id}`
  await page.route(endpoint, (route) =>
    route.request().method() === "PATCH"
      ? route.abort("failed")
      : route.continue(),
  )
  await body.fill("失败时仍保留的草稿")
  await page.keyboard.press("Control+s")
  const retry = header.getByRole("button", { name: "重试", exact: true })
  await expect(retry).toBeVisible()
  await expect(body).toHaveText("失败时仍保留的草稿")
  await expect(time).toHaveAttribute("datetime", initial.updated_at)

  await page.unroute(endpoint)
  const updated = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith(`/contents/${initial.id}`) &&
      response.request().method() === "PATCH" &&
      response.ok(),
  )
  await retry.click()
  const saved = await (await updated).json()
  expect(saved.updated_at).not.toBe(initial.updated_at)
  await expect(time).toHaveAttribute("datetime", saved.updated_at)
  await page.reload()
  await expect(body).toHaveText("失败时仍保留的草稿")
  await expect(time).toHaveAttribute("datetime", saved.updated_at)
})

test("插入及粘贴的表格在自动保存后保持可编辑", async ({ page }) => {
  await loginForNoteTest(page)
  await openNewNote(page)
  const body = page.locator(".tiptap")
  const title = page.locator('[data-placeholder][role="textbox"]')
  await title.fill("表格粘贴验收")
  await body.click()
  await page.keyboard.insertText("/table")
  await page.getByRole("button", { name: "插入表格" }).click()
  await expect(body.locator("table tr")).toHaveCount(3)
  await body.locator("th").first().click()
  await page.getByRole("button", { name: "表格", exact: true }).click()
  await page.getByRole("menuitem", { name: "在右侧加列" }).click()
  await expect(body.locator("table tr").first().locator("th")).toHaveCount(3)

  async function deleteTable() {
    await body.locator("th").first().click()
    await page.getByRole("button", { name: "表格", exact: true }).click()
    await page.getByRole("menuitem", { name: "删除表格", exact: true }).click()
    await expect(body.locator("table")).toHaveCount(0)
    await body.locator("p").first().click()
  }

  await deleteTable()

  async function paste(text: string, html?: string) {
    await body.evaluate(
      (element, { text, html }) => {
        const data = new DataTransfer()
        data.setData("text/plain", text)
        if (html) data.setData("text/html", html)
        element.dispatchEvent(
          new ClipboardEvent("paste", {
            clipboardData: data,
            bubbles: true,
            cancelable: true,
          }),
        )
      },
      { text, html },
    )
  }
  await paste(
    "类别\t说明\n因果\t起因",
    "<table><tr><th>类别</th><th>说明</th></tr><tr><td>因果</td><td>起因</td></tr></table>",
  )
  await expect(body.locator("th")).toHaveText(["类别", "说明"])
  await expect(body.locator("td")).toHaveText(["因果", "起因"])

  await deleteTable()
  await paste(
    "## 结构化笔记\n\n| 概念 | 问题 |\n| --- | --- |\n| 因果 | **为什么** |",
  )
  await expect(body.locator("h2")).toHaveText("结构化笔记")
  await expect(body.locator("th")).toHaveText(["概念", "问题"])
  await expect(body.locator("td strong")).toHaveText("为什么")
  await page.keyboard.press("Control+s")
  await expect(
    page.getByRole("status").filter({ hasText: /^(已保存|已是最新)$/ }),
  ).toBeVisible()

  await page.goto("/records")
  await page.getByRole("link", { name: "表格粘贴验收", exact: true }).click()
  await expect(body.locator("td strong")).toHaveText("为什么")
  await body.locator("td").first().click()
  await page.keyboard.press("End")
  await page.keyboard.insertText("关系")
  await expect(body.locator("td").first()).toHaveText("因果关系")
  await expect(
    page.getByRole("status").filter({ hasText: /^已保存$/ }),
  ).toBeVisible()
})

test("选区浮动格式保留选中文字，收起后不占正文空间", async ({ page }) => {
  await loginForNoteTest(page)
  await openNewNote(page)
  const body = page.locator(".tiptap")
  const toolbar = page.getByRole("group", { name: "文本格式" })
  await body.click()
  await page.keyboard.insertText("山川河流")
  await expect(toolbar).toHaveCount(0)
  await page.keyboard.press("Shift+ArrowLeft")
  await page.keyboard.press("Shift+ArrowLeft")
  await expect(toolbar).toBeInViewport({ ratio: 1 })
  await toolbar.getByRole("button", { name: "加粗" }).click()
  await expect(body.locator("strong")).toHaveText("河流")
  await toolbar.getByRole("button", { name: "文本样式" }).click()
  await page.getByRole("menuitem", { name: "二级标题" }).click()
  await expect(body.locator("h2")).toHaveText("山川河流")
  await expect(toolbar).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(toolbar).toHaveCount(0)
  await page.keyboard.press("ArrowRight")
  await page.keyboard.press("Shift+ArrowLeft")
  await expect(toolbar).toBeVisible()
  await page.keyboard.press("ArrowLeft")
  await expect(toolbar).toHaveCount(0)
  await expect(body).toHaveText("山川河流")
  await page.keyboard.press("ControlOrMeta+s")
  await expect(
    page.getByRole("status").filter({ hasText: /^已保存$/ }),
  ).toBeVisible()
  await page.reload()
  await expect(body.locator("h2 strong")).toHaveText("河流")
  await expect(toolbar).toHaveCount(0)
})

test("窄屏浮动格式靠近选区，取消下拉菜单后仍能编辑", async ({ page }) => {
  await loginForNoteTest(page)
  await openNewNote(page)
  await page.setViewportSize({ width: 320, height: 690 })
  const body = page.locator(".tiptap")
  const toolbar = page.getByRole("group", { name: "文本格式" })
  await body.click()
  await page.keyboard.insertText("晴天")
  await page.keyboard.press("Shift+ArrowLeft")
  await expect(toolbar).toBeInViewport({ ratio: 1 })
  await toolbar.getByRole("button", { name: "更多格式" }).click()
  await expect(page.getByRole("menuitem", { name: "删除线" })).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(body).toBeFocused()
  await toolbar.getByRole("button", { name: "斜体" }).click()
  await expect(body.locator("em")).toHaveText("天")
  await page.getByRole("textbox", { name: "标题", exact: true }).click()
  await expect(toolbar).toHaveCount(0)
})

test("行首斜杠插入块支持搜索、键盘操作和取消", async ({ page }) => {
  await loginForNoteTest(page)
  await openNewNote(page)
  const body = page.locator(".tiptap")
  const menu = page.getByRole("group", { name: "插入块", exact: true })
  await body.click()
  await page.keyboard.insertText("/")
  await expect(menu).toBeVisible()
  await expect(menu).toHaveCSS("width", "320px")
  await expect(menu.getByText("基础块", { exact: true })).toBeVisible()
  await expect(menu.getByText("媒体", { exact: true })).toBeVisible()
  await expect(menu.getByText("高级块", { exact: true })).toBeVisible()
  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("Enter")
  await expect(menu).toHaveCount(0)
  await expect(body.locator("h1")).toHaveCount(1)
  await page.keyboard.insertText("测试标题")
  await page.keyboard.press("Enter")
  await page.keyboard.insertText("/表格")
  await expect(menu.getByRole("button", { name: "插入表格" })).toBeVisible()
  await expect(menu.locator('[data-slot="slash-scrollbar"]')).toHaveCount(0)
  await expect(menu.getByText("媒体", { exact: true })).toHaveCount(0)
  await page.keyboard.press("Enter")
  await expect(body.locator("table")).toHaveCount(1)

  await body.fill("")
  await page.keyboard.insertText("/##")
  await expect(menu.locator('[data-active="true"]')).toContainText("二级标题")
  await page.keyboard.press("Tab")
  await expect(body.locator("h2")).toHaveCount(1)
  await page.keyboard.insertText("标题")
  await page.keyboard.press("Enter")
  await page.keyboard.insertText("/h2")
  await expect(menu).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(menu).toHaveCount(0)
  await expect(body).toContainText("/h2")
  await body.fill("")
  await page.keyboard.insertText("/")
  await menu.getByRole("button", { name: "关闭菜单" }).click()
  await expect(menu).toHaveCount(0)
  await expect(body).toHaveText("/")
  await body.fill("a/b")
  await expect(menu).toHaveCount(0)
})

test("从网页复制图片和文字，粘贴后保存为私有图片并按原顺序重开", async ({
  page,
}) => {
  await loginForNoteTest(page)
  await openNewNote(page)
  const body = page.locator(".tiptap")
  await expect(body).toBeEditable()
  const png = await page.evaluate(() => {
    const canvas = document.createElement("canvas")
    canvas.width = canvas.height = 3
    return canvas.toDataURL()
  })
  const url = "https://images.example.org/photo.png"
  await page.context().route(url, (route) =>
    route.fulfill({
      headers: { "Access-Control-Allow-Origin": "*" },
      contentType: "image/png",
      body: Buffer.from(png.split(",")[1], "base64"),
    }),
  )
  const source = await page.context().newPage()
  await source.setContent(
    `<article><strong>河岸</strong><img src="${url}"><p>拱桥</p><img src="${png}"></article>`,
  )
  await source.locator("article").evaluate((element) => {
    document.getSelection()?.selectAllChildren(element)
  })
  await source.keyboard.press("ControlOrMeta+c")
  await page.bringToFront()
  await body.click()
  const saved = page.waitForResponse(
    (response) =>
      response.url() === `${api}/api/v1/contents` && response.status() === 201,
  )
  await page.keyboard.press("ControlOrMeta+v")
  await expect(body.locator("img")).toHaveCount(2)
  const { id, attachment_ids, body: content } = await (await saved).json()
  expect(attachment_ids).toHaveLength(2)
  expect(JSON.stringify(content)).not.toMatch(/images\.example\.org|data:image/)
  await page.goto(`/n/${id}`)
  await expect(body.locator("strong")).toHaveText("河岸")
  await expect(body.locator("img").first()).toHaveJSProperty("naturalWidth", 3)
  await expect(body.locator("img").last()).toHaveJSProperty("naturalWidth", 3)
  expect(
    await body
      .locator("p, img")
      .evaluateAll((elements) =>
        elements
          .map((element) => element.textContent || element.tagName)
          .filter((value) => value !== "P"),
      ),
  ).toEqual(["河岸", "IMG", "拱桥", "IMG"])

  await source.bringToFront()
  await source
    .locator("img")
    .first()
    .evaluate((image) => {
      const range = document.createRange()
      range.selectNode(image)
      const selection = document.getSelection()!
      selection.removeAllRanges()
      selection.addRange(range)
    })
  await source.keyboard.press("ControlOrMeta+c")
  await page.bringToFront()
  await body.locator("strong").click()
  await page.keyboard.press("ControlOrMeta+v")
  await expect(body.locator("img")).toHaveCount(3)
  await source.close()
})

test("网页图片无法读取时提示用户并保留文字", async ({ page }) => {
  await loginForNoteTest(page)
  await openNewNote(page)
  const body = page.locator(".tiptap")
  await body.click()
  await page.route("https://images.example.org/private.png", (route) =>
    route.abort(),
  )
  await body.evaluate((element) => {
    const clipboardData = new DataTransfer()
    clipboardData.setData(
      "text/html",
      '<p>原文</p><img src="https://images.example.org/private.png">',
    )
    element.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData,
        bubbles: true,
        cancelable: true,
      }),
    )
  })
  await expect(body).toContainText("原文")
  await expect(page.getByText(/无法读取网页图片/)).toBeVisible()
  await expect(body.locator("img")).toHaveCount(0)
})

test("图片粘贴后可保存没有标题和文字的笔记", async ({ page }) => {
  await loginForNoteTest(page)
  await openNewNote(page)
  const body = page.locator(".tiptap")
  await body.click()
  const saved = page.waitForResponse(
    (response) =>
      response.url() === `${api}/api/v1/contents` &&
      response.request().method() === "POST" &&
      response.status() === 201,
  )
  await body.evaluate(async (element) => {
    const canvas = document.createElement("canvas")
    canvas.width = canvas.height = 2
    const image = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/png"),
    )
    if (!image) throw new Error("Could not create test image")
    const data = new DataTransfer()
    data.items.add(new File([image], "paste.png", { type: "image/png" }))
    data.setData("text/html", `<img src="${canvas.toDataURL()}">`)
    element.dispatchEvent(
      new ClipboardEvent("paste", {
        bubbles: true,
        cancelable: true,
        clipboardData: data,
      }),
    )
  })
  const { id, attachment_ids, title } = await (await saved).json()
  expect(title).toBe("")
  expect(attachment_ids).toHaveLength(1)
  await page.goto(`/n/${id}`)
  await expect(body.getByRole("img", { name: "paste.png" })).toHaveJSProperty(
    "naturalWidth",
    2,
  )
  const initial = await trackEditor(page)
  await page.getByRole("link", { name: "新建笔记", exact: true }).click()
  await expect(body.locator("img")).toHaveCount(0)
  await initial.expectReleased()
})

test("图片拖动等比缩放，重开后保留宽度，支持键盘调整和复位", async ({
  page,
}) => {
  await loginForNoteTest(page)
  await openNewNote(page)
  const body = page.locator(".tiptap")
  await body.click()
  const created = page.waitForResponse(
    (response) =>
      response.url() === `${api}/api/v1/contents` && response.status() === 201,
  )
  await body.evaluate((element) => {
    const canvas = document.createElement("canvas")
    canvas.width = 480
    canvas.height = 240
    const clipboardData = new DataTransfer()
    clipboardData.setData("text/html", `<img src="${canvas.toDataURL()}">`)
    element.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData,
        bubbles: true,
        cancelable: true,
      }),
    )
  })
  const { id, attachment_ids } = await (await created).json()
  const image = body.locator("img")
  await expect(image).toHaveCSS("width", "480px")
  await image.hover()
  const handle = body.getByRole("button", { name: "调整图片宽度" })
  await handle.hover()
  const box = (await handle.boundingBox())!
  const saved = page.waitForResponse(
    (response) =>
      response.url() === `${api}/api/v1/contents/${id}` &&
      response.request().method() === "PATCH",
  )
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 - 120, box.y + box.height / 2, {
    steps: 5,
  })
  await expect(image).toHaveCSS("width", "360px")
  await page.mouse.up()
  expect((await (await saved).json()).attachment_ids).toEqual(attachment_ids)
  await page.goto(`/n/${id}`)
  await expect(image).toHaveCSS("width", "360px")
  await expect(image).toHaveCSS("height", "180px")
  await handle.press("ArrowRight")
  await expect(image).toHaveCSS("width", "372px")
  await handle.dblclick()
  await expect(image).toHaveCSS("width", "480px")
  await page.setViewportSize({ width: 360, height: 760 })
  await expect
    .poll(() => image.evaluate((element) => element.clientWidth))
    .toBeLessThan(360)
})

for (const theme of ["light", "dark"] as const) {
  test(`斜杠菜单材质及键盘状态 · ${theme}`, async ({ page }, testInfo) => {
    const width = theme === "dark" ? 320 : 1280
    await page.setViewportSize({ width, height: 760 })
    await loginForNoteTest(page)
    await page.addInitScript((value) => {
      localStorage.setItem("luma-ui-theme", value)
    }, theme)
    await page.goto(`/?draft=${crypto.randomUUID()}`)
    const body = page.locator(".tiptap")
    await page.getByRole("textbox", { name: "标题" }).fill("周末散步")
    await body.click()
    await body.evaluate((element) => {
      const clipboardData = new DataTransfer()
      clipboardData.setData(
        "text/html",
        "<p>插入位置</p><h2>沿河的路</h2><p>风吹过树叶，河面有一层细细的波纹。</p><blockquote>下次带上相机，顺着石阶往上走。</blockquote><h3>下次想去</h3><p>咖啡馆、旧书店和渡口。</p>",
      )
      element.dispatchEvent(
        new ClipboardEvent("paste", { clipboardData, bubbles: true }),
      )
    })
    await expect(body.getByRole("heading", { name: "沿河的路" })).toBeVisible()
    const insertion = body.getByText("插入位置", { exact: true })
    await insertion.click()
    await insertion.evaluate((element) => {
      document.getSelection()?.selectAllChildren(element)
    })
    await page.keyboard.press("Backspace")
    await expect(body.locator(":scope > p").first()).toBeEmpty()
    await page.keyboard.insertText("/")
    const menu = page.getByRole("group", { name: "插入块", exact: true })
    await expect(menu).toBeVisible()
    await expect(menu).toHaveCSS("backdrop-filter", "blur(12px) saturate(1.4)")
    await menu.evaluate(async (element) => {
      await Promise.all(
        element.getAnimations().map((motion) => motion.finished),
      )
    })
    const box = (await menu.boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(15)
    expect(box.x + box.width).toBeLessThanOrEqual(width - 15)
    expect(box.y + box.height).toBeLessThanOrEqual(760)
    const initial = menu.locator('[data-active="true"]')
    await expect(initial).toHaveText("正文段落")
    const fill = await initial.evaluate(
      (element) => getComputedStyle(element).backgroundColor,
    )
    await page.keyboard.press("ArrowDown")
    await expect(initial).toHaveText(/一级标题/)
    await expect(initial).toHaveCSS("background-color", fill)
    const close = menu.getByRole("button", { name: "关闭菜单" })
    await expect(close).toBeInViewport()
    const scrollbar = menu.locator('[data-slot="slash-scrollbar"]')
    await expect(scrollbar).toBeVisible()
    await page.screenshot({ path: testInfo.outputPath("slash-menu.png") })
    if (theme === "light") {
      const viewport = menu.locator("[data-radix-scroll-area-viewport]")
      const bar = (await scrollbar.boundingBox())!
      await page.mouse.move(bar.x - 1, bar.y + 2)
      await page.mouse.wheel(0, 800)
      await expect
        .poll(() => viewport.evaluate((element) => element.scrollTop))
        .toBeGreaterThan(0)
      await expect(close).toBeInViewport()
      await page.keyboard.press("ArrowUp")
      await expect(initial).toHaveText("正文段落")
      await expect(initial).toBeInViewport()
      await page.keyboard.press("ArrowDown")
      await expect(initial).toHaveText(/一级标题/)
      const session = await page.context().newCDPSession(page)
      await session.send("Emulation.setEmulatedMedia", {
        features: [{ name: "prefers-reduced-transparency", value: "reduce" }],
      })
      await expect(menu).toHaveCSS("backdrop-filter", "none")
      await page.emulateMedia({ reducedMotion: "reduce" })
      await expect(menu).toHaveCSS("animation-name", "none")
      await session.detach()
    }
    await page.keyboard.press("Enter")
    await expect(page.locator(".tiptap h1")).toHaveCount(1)
  })
}

async function openCodeMenu(block: Locator) {
  await block.getByRole("button", { name: "更多代码操作" }).click()
  const menu = block.page().getByRole("menu")
  await expect(menu).toBeVisible()
  return menu
}

async function expectCodeMenuColors(block: Locator) {
  const page = block.page()
  const palette = await block.evaluate((el) => {
    const style = getComputedStyle(el)
    return { background: style.backgroundColor, text: style.color }
  })
  for (const name of ["代码语言", "更多代码操作"]) {
    await block.getByRole("button", { name }).click()
    const menu = page.getByRole("menu")
    await expect(menu).toHaveCSS("background-color", palette.background)
    await expect(menu).toHaveCSS("color", palette.text)
    const selected = menu.locator('[aria-checked="true"]').first()
    await selected.hover()
    await expect(selected).toHaveCSS("color", palette.text)
    await expect(selected).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)")
    if (name === "更多代码操作") {
      const highlight = await selected.evaluate(
        (el) => getComputedStyle(el).backgroundColor,
      )
      const fold = menu.getByRole("menuitem", { name: "折叠代码块" })
      await fold.hover()
      await expect(fold).toHaveCSS("color", palette.text)
      await expect(fold).toHaveCSS("background-color", highlight)
    }
    await page.keyboard.press("Escape")
    await expect(menu).toBeHidden()
  }
}

async function chooseCodeTheme(block: Locator, theme: "浅色" | "深色") {
  await block.getByRole("button", { name: `切换到${theme}代码主题` }).click()
  await expect(block).toHaveAttribute(
    "data-theme",
    theme === "深色" ? "dark" : "light",
  )
  await expect(block.page().locator(".tiptap")).toBeFocused()
}

test("代码块按需加载，选择语言并在保存后恢复", async ({ page }) => {
  const urls: string[] = []
  page.on("request", (request) => urls.push(request.url()))
  await loginForNoteTest(page)
  await openNewNote(page)
  const body = page.locator(".tiptap")
  await body.click()
  expect(urls.some((url) => url.includes("noteCodeMirror"))).toBe(false)
  await page.keyboard.insertText("/代码")
  const menu = page.getByRole("group", { name: "插入块", exact: true })
  await expect(menu.getByRole("button", { name: "代码块" })).toBeVisible()
  await page.keyboard.press("Enter")
  const language = body.getByRole("button", { name: "代码语言" })
  await expect(language).toHaveText("纯文本")
  await expect(body.locator(".note-code-preview")).toBeVisible()
  expect(urls.some((url) => url.includes("lang-python"))).toBe(false)
  await expect
    .poll(() =>
      language.evaluate((el) => {
        const bar = el.parentElement
        return (
          bar &&
          el.getBoundingClientRect().left >
            bar.getBoundingClientRect().left + bar.clientWidth / 2
        )
      }),
    )
    .toBe(true)
  await language.click()
  await expect(page.getByRole("menu")).toHaveAttribute("data-side", "bottom")
  await page.getByRole("menuitemradio", { name: "Python" }).click()
  await expect(page.locator(".tiptap")).toBeFocused()
  await expect(language).toHaveText("Python")
  await body.locator(".note-code-preview").click()
  await page.keyboard.insertText("print(42)")
  await expect(
    body.locator(".note-code-preview span").filter({ hasText: /^42$/ }),
  ).toHaveText("42")
  await page.keyboard.press("ControlOrMeta+s")
  await expect(
    page.getByRole("status").filter({ hasText: /^已保存$/ }),
  ).toBeVisible()
  await page.reload()
  await expect(language).toHaveText("Python")
  await expect(body.locator(".note-code-preview")).toHaveText("print(42)")
  await expect(
    body.locator(".note-code-preview span").filter({ hasText: /^42$/ }),
  ).toHaveText("42")
  await language.click()
  await page.getByRole("menuitemradio", { name: "纯文本" }).click()
  await expect(
    body.locator(".note-code-preview span").filter({ hasText: /^42$/ }),
  ).toHaveCount(0)
  await expect(body.locator(".note-code-preview")).toHaveText("print(42)")
})

test("代码块高亮加载失败仍能输入和撤销重做", async ({ page }) => {
  const create = await directoryCreator(page)
  const id = await create("contents", {
    title: "高亮加载失败",
    body: {
      type: "doc",
      content: [
        {
          type: "codeBlock",
          attrs: { language: "python" },
          content: [{ type: "text", text: "abc" }],
        },
      ],
    },
  })
  await page.route(
    "**/src/components/editor/code-block/highlightPreview.ts*",
    (route) => route.abort(),
  )
  const failed = page.waitForEvent("requestfailed", (req) =>
    req.url().includes("highlightPreview.ts"),
  )
  await page.goto(`/n/${id}`)
  const code = page.locator(".native-code pre code")
  await failed
  await code.click()
  await page.keyboard.press("End")
  await page.keyboard.insertText("!")
  await expect(code).toHaveText("abc!")
  await page.keyboard.press("ControlOrMeta+z")
  await expect(code).toHaveText("abc")
  await page.keyboard.press("ControlOrMeta+Shift+z")
  await expect(code).toHaveText("abc!")
})

test("长笔记代码块按视口挂载工具栏并保留修改", async ({ page }) => {
  const headers = await loginForNoteTest(page)
  const content = Array.from({ length: 411 }, (_, i) => ({
    type: "codeBlock",
    content: [{ type: "text", text: `row${i}` }],
  }))
  const res = await page.request.post(`${api}/api/v1/contents`, {
    headers,
    data: {
      request_id: crypto.randomUUID(),
      title: "按需编辑",
      body: {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "上文" }] },
          ...content,
        ],
      },
    },
  })
  expect(res.ok()).toBeTruthy()
  const { id } = await res.json()
  await page.goto(`/n/${id}`)
  const blocks = page.locator(".note-code")
  const instances = page.locator(".cm-editor")
  await expect(blocks).toHaveCount(411)
  await expect(blocks.first().locator(".note-code-bar")).toBeVisible()
  await expect(blocks.last().locator(".note-code-bar")).toHaveCount(0)
  await expect(instances).toHaveCount(0)
  await blocks.first().locator(".note-code-preview").click()
  await expect(instances).toHaveCount(0)
  await page.keyboard.press("End")
  await page.keyboard.insertText("!")
  await blocks.nth(1).locator(".note-code-preview").click()
  await expect(page.locator(".tiptap")).toBeFocused()
  await expect(instances).toHaveCount(0)
  await page.locator(".tiptap > p").first().click()
  await expect(instances).toHaveCount(0)
  await blocks.last().scrollIntoViewIfNeeded()
  await expect(blocks.last().locator(".note-code-bar")).toBeVisible()
  await expect(blocks.first().locator(".note-code-bar")).toHaveCount(0)
  await blocks.first().scrollIntoViewIfNeeded()
  await expect(blocks.first().locator(".note-code-preview")).toHaveText("row0!")
  await expect(blocks.first().locator(".code-line-number")).toHaveCount(1)
  await expect(instances).toHaveCount(0)
  await page.keyboard.press("ControlOrMeta+s")
  await expect(
    page.getByRole("status").filter({ hasText: /^已保存$/ }),
  ).toBeVisible()
  await page.reload()
  await expect(blocks.first().locator(".note-code-preview")).toHaveText("row0!")
  await expect(instances).toHaveCount(0)
})

test("历史代码块保留语言与缩进，界面操作不写入笔记", async ({ page }) => {
  const headers = await loginForNoteTest(page)
  const source = "const x = 1\n  x + 2\n  x + 3\n  x + 4"
  const code = (language: string, text: string) => ({
    type: "codeBlock",
    attrs: { language, indent: 1 },
    content: [{ type: "text", text }],
  })
  const content = [code("js", source), code("custom-lang", "a < b && c > d")]
  const res = await page.request.post(`${api}/api/v1/contents`, {
    headers,
    data: {
      request_id: crypto.randomUUID(),
      title: "历史代码块",
      body: { type: "doc", content },
    },
  })
  expect(res.ok()).toBeTruthy()
  const { id } = await res.json()
  const writes: unknown[] = []
  page.on("request", (request) => {
    if (
      request.url() === `${api}/api/v1/contents/${id}` &&
      request.method() === "PATCH"
    )
      writes.push(
        request
          .postDataJSON()
          .body.content.filter(
            (node: { type: string }) => node.type === "codeBlock",
          ),
      )
  })
  await page.goto(`/n/${id}`)
  const blocks = page.locator(".note-code")
  const block = blocks.first()
  const button = (name: string) =>
    block.getByRole("button", { name, exact: true })
  await expect(block.getByRole("button", { name: "代码语言" })).toHaveText(
    "JavaScript",
  )
  await expect(
    block.locator(".note-code-preview span").filter({ hasText: /^const$/ }),
  ).toHaveText("const")
  await expect(
    blocks.last().getByRole("button", { name: "代码语言" }),
  ).toHaveText("custom-lang")
  await expect(block.locator(".code-line-number")).toHaveCount(4)
  await expect(blocks.last().locator(".note-code-preview")).toHaveText(
    "a < b && c > d",
  )
  await page.mouse.move(0, 0)
  await expect(button("复制代码")).toHaveCSS("opacity", "0")
  await block.hover()
  await expect(button("复制代码")).toHaveCSS("opacity", "1")
  await openCodeMenu(block)
  await page.keyboard.press("Escape")
  await expect(page.getByRole("menu")).toBeHidden()
  await expect(button("更多代码操作")).toBeFocused()
  await block.hover()
  await chooseCodeTheme(block, "深色")
  await expect(blocks.last()).toHaveAttribute("data-theme", "dark")
  await chooseCodeTheme(block, "浅色")
  await expect(blocks.last()).toHaveAttribute("data-theme", "light")
  const lines = (await openCodeMenu(block)).getByRole("menuitemcheckbox", {
    name: "显示行号",
  })
  await expect(lines).toBeChecked()
  await lines.click()
  await expect(block.locator(".code-line-number")).toHaveCount(0)
  await (await openCodeMenu(block))
    .getByRole("menuitemcheckbox", { name: "自动换行" })
    .click()
  await expect(block.locator(".note-code-preview")).toHaveClass(/is-wrapped/)
  await (await openCodeMenu(block))
    .getByRole("menuitem", { name: "折叠代码块" })
    .click()
  await expect(block.locator(".note-code-preview")).toBeHidden()
  await button("展开代码块").click()
  await expect(block.page().locator(".tiptap")).toBeFocused()
  await (await openCodeMenu(block))
    .getByRole("menuitem", { name: "全屏显示代码块" })
    .click()
  await expect(block.page().locator(".tiptap")).toBeFocused()
  await openCodeMenu(block)
  await page.keyboard.press("Escape")
  await expect(page.getByRole("menu")).toBeHidden()
  await expect(block).toHaveClass(/is-fullscreen/)
  await expect
    .poll(() => block.boundingBox())
    .toMatchObject({ x: 0, y: 0, ...page.viewportSize() })
  await page.keyboard.press("Escape")
  await expect(block).not.toHaveClass(/is-fullscreen/)
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"])
  await button("复制代码").click()
  await expect(button("已复制代码")).toBeVisible()
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toBe(source)
  expect(writes).toHaveLength(0)
  await page
    .getByRole("textbox", { name: "标题", exact: true })
    .fill("旧代码块改名")
  await page.keyboard.press("ControlOrMeta+s")
  await expect.poll(() => writes).toEqual([content])
  await chooseCodeTheme(block, "深色")
  await page.reload()
  await expect(blocks.last()).toHaveAttribute("data-theme", "dark")
  await chooseCodeTheme(block, "浅色")
  await expect(blocks.last()).toHaveAttribute("data-theme", "light")
})

test("原生代码块长代码局部编辑、批量缩进和普通笔记主题隔离", async ({
  page,
}) => {
  const headers = await loginForNoteTest(page)
  const text = Array.from({ length: 600 }, (_, index) => `row${index}`).join(
    "\n",
  )
  const res = await page.request.post(`${api}/api/v1/contents`, {
    headers,
    data: {
      request_id: crypto.randomUUID(),
      title: "长代码",
      body: {
        type: "doc",
        content: [
          {
            type: "codeBlock",
            attrs: { language: null },
            content: [{ type: "text", text }],
          },
        ],
      },
    },
  })
  expect(res.ok()).toBeTruthy()
  const { id } = await res.json()
  await page.goto(`/n/${id}`)
  const field = page.locator(".note-code-preview")
  const block = page.locator(".note-code")
  await page.locator(".note-code-preview").click({ position: { x: 64, y: 20 } })
  await expect(field).toBeVisible()
  const appTheme = await page.locator("html").getAttribute("class")
  async function selectCode(end: number) {
    await field.locator("code").evaluate((el, offset) => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      const first = walker.nextNode()!
      if (offset === 1) window.getSelection()?.collapse(first, 1)
      else
        window
          .getSelection()
          ?.setBaseAndExtent(first, 0, walker.nextNode()!, offset)
    }, end)
    await expect
      .poll(() => page.evaluate(() => window.getSelection()?.focusOffset))
      .toBe(end)
  }
  await selectCode(1)
  await chooseCodeTheme(block, "深色")
  await page.keyboard.type("X")
  await expect(field).toHaveText(/^rXow0/)
  await page.keyboard.press("Backspace")
  await expectCodeMenuColors(block)
  await expect(page.locator("html")).toHaveAttribute("class", appTheme ?? "")
  await expect(block).toHaveCSS("background-color", "rgb(40, 44, 52)")
  await chooseCodeTheme(block, "浅色")
  await expect(block).toHaveCSS("background-color", "rgb(247, 248, 250)")
  await selectCode(4)
  await page.keyboard.press("Tab")
  const changed = page.waitForRequest(
    (req) =>
      req.url() === `${api}/api/v1/contents/${id}` && req.method() === "PATCH",
  )
  await page.keyboard.press("ControlOrMeta+s")
  const code = (await changed).postDataJSON().body.content[0]
  expect(code.content[0].text).toBe(
    `  row0\n  row1\n${text.slice(text.indexOf("row2"))}`,
  )
  await page.keyboard.press("ControlOrMeta+z")
  await expect(field).toHaveText(/^row0/)
})

async function pasteCode(page: Page, data: Record<string, string>) {
  await page.locator(".tiptap").evaluate((editor, formats) => {
    const clipboardData = new DataTransfer()
    for (const [type, value] of Object.entries(formats))
      clipboardData.setData(type, value)
    editor.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData,
        bubbles: true,
        cancelable: true,
      }),
    )
  }, data)
}

test("粘贴到空代码块自动识别 JavaScript，撤销重做和保存重开保留语言", async ({
  page,
}) => {
  const create = await directoryCreator(page)
  const id = await create("contents", {
    title: "代码语言识别",
    body: { type: "doc", content: [{ type: "codeBlock" }] },
  })
  await page.goto(`/n/${id}`)
  const code = page.locator(".native-code pre code")
  const language = page.getByRole("button", { name: "代码语言", exact: true })
  await expect(language).toHaveText("纯文本")
  await page.locator(".native-code pre").click()
  const source =
    "const twice = (n) => {\n  return n * 2;\n};\n\nconsole.log(twice(21));"
  await pasteCode(page, { "text/plain": source.replace(/\n/g, "\r\n") })
  await expect(code).toHaveJSProperty("textContent", source)
  await expect(language).toHaveText("JavaScript")
  await expect(
    code.locator("span").filter({ hasText: /^const$/ }),
  ).toBeVisible()
  await page.keyboard.press("ControlOrMeta+z")
  await expect(code).toHaveJSProperty("textContent", "")
  await expect(language).toHaveText("纯文本")
  await page.keyboard.press("ControlOrMeta+Shift+z")
  await expect(language).toHaveText("JavaScript")
  await page.keyboard.press("ControlOrMeta+s")
  await expect(
    page.getByRole("status").filter({ hasText: /^已保存$/ }),
  ).toBeVisible()
  await page.reload()
  await expect(language).toHaveText("JavaScript")
  await expect(code).toHaveJSProperty("textContent", source)
})

test("代码粘贴优先用来源语言，保留目标语言和普通文字", async ({ page }) => {
  const create = await directoryCreator(page)
  const id = await create("contents", {
    title: "粘贴语言优先级",
    body: {
      type: "doc",
      content: [
        { type: "codeBlock" },
        { type: "codeBlock" },
        { type: "codeBlock", attrs: { language: "python" } },
        { type: "codeBlock" },
        { type: "paragraph" },
      ],
    },
  })
  await page.goto(`/n/${id}`)
  const blocks = page.locator(".native-code")
  const language = page.getByRole("button", { name: "代码语言", exact: true })
  const focus = (index: number) => blocks.nth(index).locator("pre").click()
  await focus(0)
  await pasteCode(page, {
    "text/plain": "a + b",
    "text/html": '<pre data-language="js"><code>a + b</code></pre>',
  })
  await expect(language.nth(0)).toHaveText("JavaScript")
  await focus(1)
  await pasteCode(page, {
    "text/plain": "const n = 1",
    "vscode-editor-data": JSON.stringify({ mode: "typescript" }),
  })
  await expect(language.nth(1)).toHaveText("TypeScript")
  await focus(2)
  await pasteCode(page, { "text/plain": "console.log(1)" })
  await expect(language.nth(2)).toHaveText("Python")
  await focus(3)
  await pasteCode(page, { "text/plain": "今天学习 console.log() 的用法" })
  await expect(language.nth(3)).toHaveText("纯文本")
  await pasteCode(page, { "text/plain": "const n = 1" })
  await expect(language.nth(3)).toHaveText("纯文本")
  await page.locator(".tiptap > p").last().click()
  await pasteCode(page, { "text/plain": "JavaScript 笔记里的 const 和 let" })
  await expect(page.locator(".tiptap > p")).toHaveText(
    "JavaScript 笔记里的 const 和 let",
  )
  await expect(blocks).toHaveCount(4)
})

test("复制代码保留短片段的 JavaScript 标签，纯文本仍是原文", async ({
  page,
}) => {
  const create = await directoryCreator(page)
  const text = "a < b && b > c"
  const id = await create("contents", {
    title: "短片段复制",
    body: {
      type: "doc",
      content: [
        {
          type: "codeBlock",
          attrs: { language: "js" },
          content: [{ type: "text", text }],
        },
        { type: "codeBlock" },
      ],
    },
  })
  await page.goto(`/n/${id}`)
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"])
  const blocks = page.locator(".native-code")
  await blocks.first().hover()
  await blocks.first().getByRole("button", { name: "复制代码" }).click()
  await expect(
    blocks.first().getByRole("button", { name: "已复制代码" }),
  ).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(text)
  await blocks.last().locator("pre").click()
  await page.keyboard.press("ControlOrMeta+v")
  await expect(blocks.last().locator("pre code")).toHaveJSProperty(
    "textContent",
    text,
  )
  await expect(
    blocks.last().getByRole("button", { name: "代码语言" }),
  ).toHaveText("JavaScript")
  await expect(blocks).toHaveCount(2)
})

test("粘贴到正文的网页代码块和无语言围栏按语法高亮", async ({ page }) => {
  await loginForNoteTest(page)
  await openNewNote(page)
  const body = page.locator(".tiptap")
  const language = body.getByRole("button", { name: "代码语言", exact: true })
  await body.click()
  await pasteCode(page, {
    "text/html":
      "<p>示例</p><pre><code>console.log(123)</code></pre><p>说明</p>",
  })
  await expect(language).toHaveText("JavaScript")
  await expect(body.locator("p").first()).toHaveText("示例")
  await page.keyboard.press("ControlOrMeta+End")
  await page.keyboard.press("Enter")
  await pasteCode(page, {
    "text/plain": "```\nfunction greet() {\n  return 123;\n}\n```",
  })
  await expect(language).toHaveText(["JavaScript", "JavaScript"])
})

test("无标记的粘贴仅按明确语法识别，短表达式保留纯文本", async ({ page }) => {
  await loginForNoteTest(page)
  await openNewNote(page)
  const body = page.locator(".tiptap")
  await body.click()
  await pasteCode(page, {
    "text/html": [
      "<pre>items.map(x =&gt; x * 2)</pre>",
      "<pre>function twice(x: number) { return x * 2; }</pre>",
      "<pre>def twice(x):\n    return x * 2</pre>",
      "<pre>SELECT value FROM samples</pre>",
      "<pre>a + b</pre>",
    ].join(""),
  })
  await expect(body.getByRole("button", { name: "代码语言" })).toHaveText([
    "JavaScript",
    "TypeScript",
    "Python",
    "SQL",
    "纯文本",
  ])
})

test("深色窄屏粘贴 Markdown 围栏代码按语言高亮并保留缩进", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 320, height: 720 })
  await page.addInitScript(() => localStorage.setItem("luma-ui-theme", "dark"))
  await loginForNoteTest(page)
  await page.goto(`/?draft=${crypto.randomUUID()}`)
  const body = page.locator(".tiptap")
  await body.click()
  await body.evaluate((element) => {
    const data = new DataTransfer()
    data.setData("text/plain", "```python\ndef hello():\n    return 123\n```")
    element.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData: data,
        bubbles: true,
        cancelable: true,
      }),
    )
  })
  await expect(body.locator(".note-code")).toHaveAttribute("data-theme", "dark")
  await expect(body.locator(".note-code")).toHaveCSS(
    "background-color",
    "rgb(40, 44, 52)",
  )
  await expect(body.getByRole("button", { name: "复制代码" })).toBeInViewport({
    ratio: 1,
  })
  await expect(
    body.locator(".note-code-preview span").filter({ hasText: /^123$/ }),
  ).toHaveText("123")
  await expect(body.locator(".note-code-preview")).toHaveJSProperty(
    "textContent",
    "def hello():\n    return 123",
  )
  await body.locator(".note-code").screenshot({
    path: testInfo.outputPath("code-dark.png"),
    animations: "disabled",
  })
  await chooseCodeTheme(body.locator(".note-code"), "浅色")
  await expect(body.locator(".note-code")).toHaveCSS(
    "background-color",
    "rgb(247, 248, 250)",
  )
  await expect(
    body.getByRole("button", { name: "更多代码操作" }),
  ).toBeInViewport({ ratio: 1 })
  await expect(body.locator(".note-code")).toHaveAttribute(
    "data-theme",
    "light",
  )
  await expect(page.locator("html")).toHaveClass(/dark/)
  await body.locator(".note-code").screenshot({
    path: testInfo.outputPath("code-light.png"),
    animations: "disabled",
  })
  await expectCodeMenuColors(body.locator(".note-code"))
})

test("长正文保留屏外文本，跨屏定位后可以编辑并重开", async ({ page }) => {
  const create = await directoryCreator(page)
  const paragraph = (text: string) => ({
    type: "paragraph",
    content: [{ type: "text", text }],
  })
  const id = await create("contents", {
    title: "长正文定位",
    body: {
      type: "doc",
      content: Array.from({ length: 24 }, (_, index) => [
        {
          type: "heading",
          attrs: { level: 2 },
          content: [{ type: "text", text: `第${index + 1}节` }],
        },
        ...Array.from({ length: 10 }, () =>
          paragraph("这段正文有多行，跳转后标题仍需对齐。".repeat(12)),
        ),
      ])
        .flat()
        .concat(paragraph("全文结尾")),
    },
  })
  await page.goto(`/n/${id}`)
  const body = page.locator(".tiptap")
  const end = body.locator("p").last()
  await expect(body).toBeEditable()
  await expect(end).toHaveText("全文结尾")
  await expect(end).toHaveCSS("content-visibility", "auto")
  await expect(end).not.toBeInViewport()
  await page.getByRole("button", { name: "本文目录" }).click()
  await page.getByRole("button", { name: "第20节", exact: true }).click()
  const target = body.getByRole("heading", { name: "第20节" })
  await expect(target).toBeInViewport()
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  )
  await expect(target).toBeInViewport()
  await target.click()
  await page.keyboard.press("End")
  await page.keyboard.insertText("补充")
  await page.keyboard.press("ControlOrMeta+s")
  await expect(
    page.getByRole("status").filter({ hasText: /^已保存$/ }),
  ).toBeVisible()
  await page.reload()
  await expect(target).toHaveText("第20节补充")
  await expect(end).toHaveText("全文结尾")
})

test("本文目录按层级导航，跟随滚动并在窄屏定位同名标题", async ({
  page,
}, info) => {
  const headers = await loginForNoteTest(page)
  const chapters = Array.from({ length: 60 }, (_, index) => ({
    type: "heading",
    attrs: { level: (index % 3) + 1 },
    content: [
      {
        type: "text",
        text: index % 3 === 1 ? "本节练习" : `章节 ${index + 1}`,
      },
    ],
  }))
  const response = await page.request.post(`${api}/api/v1/contents`, {
    headers,
    data: {
      request_id: crypto.randomUUID(),
      title: "学习笔记",
      body: {
        type: "doc",
        content: chapters.flatMap((heading) => [
          heading,
          ...Array.from({ length: 8 }, () => ({
            type: "paragraph",
            content: [
              { type: "text", text: "整理章节笔记，复习这一节的内容。" },
            ],
          })),
        ]),
      },
    },
  })
  expect(response.ok()).toBeTruthy()
  const { id } = await response.json()
  const changes: string[] = []
  page.on("request", (request) => {
    if (
      request.method() === "PATCH" &&
      request.url().endsWith(`/contents/${id}`)
    )
      changes.push(request.url())
  })
  await page.goto(`/n/${id}`)
  const trigger = page.getByRole("button", { name: "本文目录" })
  const menu = page.getByRole("navigation", { name: "本文目录" })
  const items = menu.getByRole("button")
  const current = menu.locator("[aria-current=location]")
  const stage = page.locator(".studio-stage")
  const body = page.locator(".tiptap")
  const headings = body.getByRole("heading")
  await trigger.hover()
  await expect(items).toHaveCount(chapters.length)
  await expect(current).toHaveText("章节 1")
  await expect(items.first()).toHaveCSS("padding-inline-start", "12px")
  await expect(items.nth(2)).toHaveCSS("padding-inline-start", "38px")
  await page.screenshot({ path: info.outputPath("outline.png") })
  await items.nth(4).click()
  await expect(menu).toBeHidden()
  await expect(headings.nth(4)).toBeInViewport()
  await trigger.press("Enter")
  await expect(items.nth(4)).toBeFocused()
  await page.keyboard.press("Escape")
  await expect(trigger).toBeFocused()
  await stage.evaluate((element) => element.scrollBy(0, 400))
  await trigger.hover()
  await expect(current).toHaveText("章节 6")
  await stage.evaluate((element) => element.scrollTo(0, element.scrollHeight))
  await expect(current).toHaveText("章节 60")
  await expect(current).toBeInViewport()
  await page.mouse.move(20, 300)
  await expect(menu).toBeHidden()
  await trigger.hover()
  await expect(menu).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(menu).toBeHidden()
  await page.setViewportSize({ width: 390, height: 760 })
  await page
    .locator(".studio-header")
    .getByRole("button", { name: "本文目录" })
    .hover()
  await expect(menu).toBeVisible()
  await page.screenshot({ path: info.outputPath("outline-mobile.png") })
  await items.nth(7).click()
  await expect(menu).toBeHidden()
  await expect(headings.nth(7)).toBeInViewport()
  expect((await headings.nth(7).boundingBox())!.y).toBeGreaterThanOrEqual(
    (await page.locator(".studio-header").boundingBox())!.height,
  )
  expect(changes).toEqual([])

  // Inserting text shifts later headings without changing any menu labels.
  await body.locator("p").first().click()
  await page.keyboard.insertText("补充第一节的说明")
  await trigger.hover()
  await items.nth(40).click()
  await expect(headings.nth(40)).toBeInViewport()
})

test("本文目录重载后悬停或点击均不固定，离开条纹和列表即收起", async ({
  page,
}) => {
  const headers = await loginForNoteTest(page)
  const response = await page.request.post(`${api}/api/v1/contents`, {
    headers,
    data: {
      request_id: crypto.randomUUID(),
      title: "目录悬停",
      body: {
        type: "doc",
        content: ["第一节", "第二节", "第三节"].map((text) => ({
          type: "heading",
          attrs: { level: 2 },
          content: [{ type: "text", text }],
        })),
      },
    },
  })
  expect(response.ok()).toBeTruthy()
  const { id } = await response.json()
  await page.goto(`/n/${id}`)
  const rail = page.getByRole("button", { name: "本文目录" })
  const menu = page.getByRole("navigation", { name: "本文目录" })
  const item = menu.getByRole("button", { name: "第二节" })
  const body = page.locator(".tiptap h2").first()
  await expect(rail).toBeVisible()
  await page.reload()
  await body.hover()
  await rail.hover()
  await expect(item).toBeVisible()
  await body.hover()
  await expect(menu).toBeHidden()

  for (const click of [false, true]) {
    await rail.hover()
    await expect(item).toBeVisible()
    if (click) await rail.click()
    await item.hover()
    // Stay in the list past the close delay before moving to another row.
    await page.waitForTimeout(200)
    await expect(item).toBeVisible()
    await menu.getByRole("button", { name: "第三节" }).hover()
    await body.hover()
    await expect(menu).toBeHidden()
  }

  // Block bubbling at the target to simulate missed delegated pointer events.
  await rail.evaluate((element) => {
    for (const type of ["pointerover", "pointermove"]) {
      element.addEventListener(type, (event) => event.stopPropagation())
    }
  })
  await rail.hover()
  await expect(item).toBeVisible({ timeout: 1500 })
  await item.hover()
  await item.evaluate((element) => {
    element.addEventListener("pointerout", (event) => event.stopPropagation())
  })
  await body.hover()
  await expect(menu).toBeHidden({ timeout: 1500 })

  // The mouse can leave before React commits a large list. No further
  // movement should be needed to close the preview.
  await rail.evaluate((element) => {
    const outside = document.querySelector(".tiptap")!
    const init = { bubbles: true, pointerType: "mouse" }
    element.dispatchEvent(new PointerEvent("pointerover", init))
    element.dispatchEvent(
      new PointerEvent("pointerout", { ...init, relatedTarget: outside }),
    )
    outside.dispatchEvent(new PointerEvent("pointermove", init))
  })
  await page.waitForTimeout(250)
  await expect(menu).toBeHidden({ timeout: 1000 })
})

test("本文目录随正文标题增删和改名更新", async ({ page }) => {
  await loginForNoteTest(page)
  await page.addInitScript(() => localStorage.setItem("luma-ui-theme", "dark"))
  await openNewNote(page)
  const body = page.locator(".tiptap")
  const trigger = page.getByRole("button", { name: "本文目录" })
  await body.click()
  await page.keyboard.type("# ")
  await page.keyboard.insertText("准备")
  await expect(trigger).toHaveCount(0)
  await page.keyboard.press("Enter")
  await page.keyboard.type("## ")
  await page.keyboard.insertText("示例")
  await expect(trigger).toBeVisible()
  await page.keyboard.insertText("代码")
  const entry = page.getByRole("button", { name: "示例代码" })
  await body.locator("h2").hover()
  const rail = (await trigger.boundingBox())!
  await page.mouse.move(
    page.viewportSize()!.width - 1,
    rail.y + rail.height / 2,
  )
  await expect(entry).toBeVisible()
  await expect(body).toBeFocused()
  await entry.hover()
  await expect(entry).toBeVisible()
  await body.locator("h2").hover()
  await expect(entry).toBeHidden()
  await trigger.click()
  await expect(entry).toBeVisible()
  await page.mouse.move(0, 0)
  await expect(entry).toBeHidden()
  await body.locator("h2").click()
  await page.keyboard.press("End")
  for (let i = 0; i < 4; i++) await page.keyboard.press("Backspace")
  await expect(trigger).toHaveCount(0)
})

test("待办、折叠、提示框、目录和笔记链接保存后可重开", async ({ page }) => {
  const headers = await loginForNoteTest(page)
  const target = await page.request.post(`${api}/api/v1/contents`, {
    headers,
    data: { request_id: crypto.randomUUID(), title: "笔记链接测试目标" },
  })
  expect(target.ok()).toBeTruthy()
  const { id: targetId } = await target.json()
  await openNewNote(page)
  const saved = await page.request.post(`${api}/api/v1/contents`, {
    headers,
    data: {
      request_id: crypto.randomUUID(),
      title: "正文块往返",
      body: {
        type: "doc",
        content: [
          {
            type: "heading",
            attrs: { level: 2 },
            content: [{ type: "text", text: "章节" }],
          },
          {
            type: "taskList",
            content: [
              {
                type: "taskItem",
                attrs: { checked: false },
                content: [
                  {
                    type: "paragraph",
                    content: [{ type: "text", text: "待完成" }],
                  },
                ],
              },
            ],
          },
          {
            type: "details",
            attrs: { open: false },
            content: [
              {
                type: "detailsSummary",
                content: [{ type: "text", text: "摘要" }],
              },
              {
                type: "detailsContent",
                content: [
                  {
                    type: "paragraph",
                    content: [{ type: "text", text: "折叠内容" }],
                  },
                ],
              },
            ],
          },
          {
            type: "callout",
            content: [
              {
                type: "paragraph",
                content: [{ type: "text", text: "提示内容" }],
              },
            ],
          },
          { type: "noteToc" },
          { type: "paragraph" },
        ],
      },
    },
  })
  expect(saved.ok()).toBeTruthy()
  const { id } = await saved.json()
  await page.goto(`/n/${id}`)
  const body = page.locator(".tiptap")
  await expect(body.locator("aside")).toHaveText("提示内容")
  await expect(
    body.getByRole("button", { name: "章节", exact: true }),
  ).toBeVisible()
  await expect(body.getByText("折叠内容")).toBeHidden()
  await body.getByRole("button", { name: "展开折叠块" }).click()
  await expect(body.getByText("折叠内容")).toBeVisible()
  const checkbox = body.getByRole("checkbox")
  const box = await checkbox.boundingBox()
  const taskText = await body.getByText("待完成", { exact: true }).boundingBox()
  expect(box).not.toBeNull()
  expect(taskText).not.toBeNull()
  expect(box!.x + box!.width).toBeLessThan(taskText!.x)
  expect(box!.y + box!.height / 2).toBeGreaterThan(taskText!.y)
  expect(box!.y + box!.height / 2).toBeLessThan(taskText!.y + taskText!.height)
  await checkbox.check()
  await body.locator(":scope > p").last().click()
  await page.keyboard.insertText("/链接")
  await page.keyboard.press("Enter")
  const picker = page.getByRole("dialog")
  await picker.getByPlaceholder("搜索笔记标题").fill("笔记链接测试目标")
  await picker.getByRole("button", { name: "笔记链接测试目标" }).click()
  const link = body.getByRole("link", { name: "笔记链接测试目标" })
  await expect(link).toHaveAttribute("href", `/n/${targetId}`)
  await expect
    .poll(async () => {
      const response = await page.request.get(`${api}/api/v1/contents/${id}`, {
        headers,
      })
      return JSON.stringify((await response.json()).body)
    })
    .toContain(`/n/${targetId}`)
  await page.reload()
  await expect(body.getByRole("checkbox")).toBeChecked()
  await expect(body.getByText("折叠内容")).toBeVisible()
  await expect(link).toHaveAttribute("href", `/n/${targetId}`)
})

test("斜杠菜单插入表格后可以拖宽列并删除", async ({ page }) => {
  await loginForNoteTest(page)
  await openNewNote(page)
  const body = page.locator(".tiptap")
  await body.click()
  await page.keyboard.insertText("/表格")
  await page.getByRole("button", { name: "插入表格" }).click()
  const cell = body.locator("th").first()
  await cell.click()
  const right = body.getByRole("button", { name: "在右侧加列" })
  const bottom = body.getByRole("button", { name: "在下方加行" })
  await expect(right).toHaveCSS("opacity", "0")
  await expect(bottom).toHaveCSS("opacity", "0")
  await right.hover()
  await expect(right).toHaveCSS("opacity", "1")
  await expect(bottom).toHaveCSS("opacity", "0")
  await bottom.hover()
  await expect(bottom).toHaveCSS("opacity", "1")
  await expect(right).toHaveCSS("opacity", "0")
  const before = (await cell.boundingBox())!
  await page.mouse.move(
    before.x + before.width - 1,
    before.y + before.height / 2,
  )
  await expect(body.locator(".column-resize-handle").first()).toBeVisible()
  await page.mouse.down()
  await page.mouse.move(
    before.x + before.width + 79,
    before.y + before.height / 2,
    { steps: 5 },
  )
  await page.mouse.up()
  expect((await cell.boundingBox())!.width).toBeGreaterThan(before.width + 40)
  await cell.click()
  await page.getByRole("button", { name: "表格", exact: true }).click()
  await page.getByRole("menuitem", { name: "删除表格", exact: true }).click()
  await expect(body.locator("table")).toHaveCount(0)
})

test.describe("表格快捷操作", () => {
  test.use({ hasTouch: true })
  test("每张表右侧加列、底部加行，重开后支持触屏操作", async ({ page }) => {
    await loginForNoteTest(page)
    await openNewNote(page)
    const body = page.locator(".tiptap")
    await body.click()
    await page.keyboard.insertText("/表格")
    await page.getByRole("button", { name: "插入表格" }).click()
    const rows = body.locator("tr")
    await rows.last().locator("td").first().click()
    await page.keyboard.insertText("末行")
    const bottom = body.getByRole("button", { name: "在下方加行" })
    const right = body.getByRole("button", { name: "在右侧加列" })
    await rows.first().hover()
    await expect(bottom).toHaveCount(1)
    await expect(right).toHaveCount(1)
    const table = (await body.locator("table").boundingBox())!
    expect((await right.boundingBox())!.x).toBeGreaterThanOrEqual(
      table.x + table.width,
    )
    expect((await bottom.boundingBox())!.y).toBeGreaterThanOrEqual(
      table.y + table.height,
    )
    await right.click()
    await expect(rows.first().locator("th")).toHaveCount(3)
    await bottom.click()
    await expect(rows).toHaveCount(4)
    await page.keyboard.insertText("新行")
    await expect(rows.nth(2)).toContainText("末行")
    await expect(rows.last()).toContainText("新行")
    await page.keyboard.press("ControlOrMeta+s")
    await expect(
      page.getByRole("status").filter({ hasText: /已保存/ }),
    ).toBeVisible()
    await page.goto("/")
    await expect(rows).toHaveCount(4)
    await page.setViewportSize({ width: 390, height: 844 })
    await expect(rows.last().locator("td")).toHaveCount(3)
    await bottom.tap()
    await expect(rows).toHaveCount(5)
  })
})

async function openBlockTest(page: Page) {
  await loginForNoteTest(page)
  await openNewNote(page)
  const body = page.locator(".tiptap")
  await body.click()
  await page.keyboard.insertText("河岸")
  await page.keyboard.press("Enter")
  await page.keyboard.insertText("拱桥")
  await page.keyboard.press("Enter")
  await page.keyboard.insertText("落日")
  const grip = page.getByRole("button", { name: "块操作", exact: true })
  const item = (name: string) =>
    page.getByRole("menuitem", { name, exact: true })
  const menu = async (index: number) => {
    await body.locator(":scope > *").nth(index).hover()
    await grip.click()
    await expect(body.locator(".note-block-active")).toHaveCount(1)
  }
  return { body, grip, menu, item }
}

test("块菜单以悬停段落为目标，转换、缩进和插入后可重开", async ({
  page,
}, testInfo) => {
  const { body, menu, item } = await openBlockTest(page)
  await menu(1)
  await expect(body.locator(".note-block-active")).toHaveText("拱桥")
  await item("转化为").hover()
  await expect(item("二级标题")).toBeVisible()
  await page.screenshot({
    path: testInfo.outputPath("blocks-round1.png"),
    animations: "disabled",
  })
  await item("二级标题").click()
  await expect(body.locator("h2")).toHaveText("拱桥")
  await menu(1)
  await item("缩进").hover()
  await item("增加缩进").click()
  await expect(body.locator("h2")).toHaveAttribute("data-indent", "1")
  await body.locator("h2").hover()
  await page.getByRole("button", { name: "在下方添加", exact: true }).click()
  await item("待办列表").click()
  await page.keyboard.insertText("买咖啡")
  await expect(body.locator("li p")).toHaveText("买咖啡")
  await page.keyboard.press("ControlOrMeta+s")
  await expect(
    page.getByRole("status").filter({ hasText: /^已保存$/ }),
  ).toBeVisible()
  await page.reload()
  await expect(body.locator("h2")).toHaveText("拱桥")
  await expect(body.locator("h2")).toHaveAttribute("data-indent", "1")
  await expect(body.locator("li p")).toHaveText("买咖啡")
})

test("块菜单复制、剪切、删除及撤销，剪贴板拒绝时保留原文", async ({ page }) => {
  const { body, menu, item } = await openBlockTest(page)
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        write: async ([data]: ClipboardItem[]) => {
          document.body.dataset.clipboard = await (
            await data.getType("text/html")
          ).text()
        },
      },
    })
  })
  await menu(0)
  await item("复制").click()
  await expect(page.locator("body")).toHaveAttribute("data-clipboard", /河岸/)
  await menu(1)
  await item("剪切").click()
  await expect(body.locator("p")).toHaveText(["河岸", "落日"])
  await expect(page.locator("body")).toHaveAttribute("data-clipboard", /拱桥/)
  await page.keyboard.press("ControlOrMeta+z")
  await expect(body.locator("p")).toHaveText(["河岸", "拱桥", "落日"])
  await menu(1)
  await item("创建副本").click()
  await expect(body.locator("p")).toHaveText(["河岸", "拱桥", "拱桥", "落日"])
  await menu(2)
  await item("删除").click()
  await expect(body.locator("p")).toHaveText(["河岸", "拱桥", "落日"])
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", { value: undefined })
  })
  await menu(0)
  await item("剪切").click()
  await expect(
    page.getByText("无法写入剪贴板，原文已保留").first(),
  ).toBeVisible()
  await expect(body.locator("p")).toHaveText(["河岸", "拱桥", "落日"])
})

test("块手柄拖拽显示落点，移动整段并可撤销", async ({ page }) => {
  const { body, grip } = await openBlockTest(page)
  await body.locator("p").first().hover()
  await expect(grip).toBeVisible()
  const dest = await body.locator("p").last().boundingBox()
  if (!dest) throw new Error("Missing drag target")
  await grip.hover()
  await page.mouse.down()
  await page.mouse.move(dest.x + 30, dest.y + dest.height + 4, { steps: 12 })
  await page.mouse.move(dest.x + 32, dest.y + dest.height + 5)
  await expect(page.locator(".note-block-drop")).toBeVisible()
  await page.mouse.up()
  await expect(body.locator("p")).toHaveText(["拱桥", "落日", "河岸"])
  await body.click()
  await page.keyboard.press("ControlOrMeta+z")
  await expect(body.locator("p")).toHaveText(["河岸", "拱桥", "落日"])
})

test("窄屏通过顶栏或键盘打开块菜单", async ({ page }, testInfo) => {
  const { body, item } = await openBlockTest(page)
  await page.setViewportSize({ width: 360, height: 720 })
  await page.keyboard.press("Shift+F10")
  await item("上移").click()
  await expect(body.locator("p")).toHaveText(["河岸", "落日", "拱桥"])
  await page
    .locator(".studio-header")
    .getByRole("button", { name: "块操作" })
    .click()
  await item("在下方添加").click()
  await expect(item("引用")).toBeVisible()
  await page.screenshot({
    path: testInfo.outputPath("blocks-narrow.png"),
    animations: "disabled",
  })
  await expect(item("引用")).toBeInViewport({ ratio: 1 })
  await item("引用").click()
  await expect(body).toBeFocused()
  await page.keyboard.insertText("晚风")
  await expect(body.locator("blockquote")).toHaveText("晚风")
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(360)
})

test("深色英文块菜单可连续切换类型且表格作为整体操作", async ({ page }) => {
  const { body } = await openBlockTest(page)
  await page.getByRole("button", { name: "EN", exact: true }).click()
  await page.evaluate(() => document.documentElement.classList.add("dark"))
  const action = (name: string) =>
    page.getByRole("menuitem", { name, exact: true })
  const grip = page.getByRole("button", { name: "Block actions", exact: true })
  for (const [label, selector] of [
    ["Quote", "blockquote"],
    ["Bullet list", "ul"],
    ["Callout", "aside"],
    ["Toggle block", "summary"],
    ["Heading 6", "h6"],
    ["Code block", ".note-code-host"],
    ["Paragraph", "p"],
  ] as const) {
    await body.locator(":scope > *").nth(1).hover()
    await grip.click()
    await action("Turn into").hover()
    await action(label).click()
    await expect(
      body.locator(selector).filter({ hasText: "拱桥" }),
    ).toBeVisible()
  }
  await body.locator("p").nth(1).hover()
  await page.getByRole("button", { name: "Add below", exact: true }).click()
  await action("Insert table").click()
  await expect(body.locator("tr")).toHaveCount(3)
  await body.locator("th").first().hover()
  await grip.click()
  await expect(action("Turn into")).toHaveCount(0)
  await action("Move up").click()
  await expect(body.locator(":scope > *").nth(1).locator("table")).toBeVisible()
})

test("首次保存请求期间继续编辑，刷新草稿恢复同一篇且主动新建不串文", async ({
  page,
}) => {
  await loginForNoteTest(page)
  await openNewNote(page)
  const body = page.locator(".tiptap")
  let release = () => {}
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route("**/api/v1/contents", async (route) => {
    if (route.request().method() === "POST") await gate
    await route.continue()
  })
  const started = page.waitForRequest(
    (req) => req.method() === "POST" && req.url().endsWith("/contents"),
  )
  const saved = page.waitForResponse(
    (res) =>
      res.request().method() === "PATCH" &&
      res.url().includes("/api/v1/contents/") &&
      res.ok(),
  )
  await body.fill("第一段")
  await page.keyboard.press("ControlOrMeta+s")
  await started
  try {
    await page.keyboard.press("End")
    await page.keyboard.press("Enter")
    await page.keyboard.insertText("第二段")
  } finally {
    release()
  }
  await saved
  await expect(body.locator("p")).toHaveText(["第一段", "第二段"])
  await expect(page).toHaveURL(/\/n\/[0-9a-f-]{36}$/)
  const savedUrl = page.url()
  await page.reload()
  await expect(page).toHaveURL(savedUrl)
  await expect(body.locator("p")).toHaveText(["第一段", "第二段"])
  await page.getByRole("link", { name: "新建笔记", exact: true }).click()
  await expect(body).toHaveText("")
})

test("行内新建文件夹时可更正重名，子文件夹归属正确且不打断当前笔记", async ({
  page,
}) => {
  const create = await directoryCreator(page)
  const rootFolder = await create("folders", { name: "项目集" })
  const root = await create("folders", { parent_id: rootFolder, name: "调研" })
  const note = await create("contents", {
    title: "工作日志",
    folder_id: rootFolder,
  })
  await page.goto(`/n/${note}`)
  const body = page.locator(".tiptap")
  await body.fill("记录今天的进展")
  const url = page.url()
  const sidebar = page.locator('[data-sidebar="sidebar"]')
  const form = sidebar.getByRole("form", { name: "新建文件夹" })
  const field = form.getByRole("textbox")
  const addFolder = async (parent: string) => {
    await sidebar
      .getByRole("button", { name: `在「${parent}」下新建`, exact: true })
      .click()
    await page.getByRole("menuitem", { name: "新建文件夹" }).click()
    await expect(field).toBeFocused()
  }
  await addFolder("项目集")
  await field.fill("调研")
  await field.press("Enter")
  await expect(form.getByRole("alert")).toContainText("已存在")
  await expect(field).toHaveValue("调研")
  await expect(field).toBeFocused()
  await field.fill("纪要")
  await field.press("Enter")
  await expect(
    sidebar.getByRole("link", { name: "纪要", exact: true }),
  ).toBeVisible()

  await addFolder("调研")
  await field.fill("访谈")
  const request = page.waitForRequest(
    (req) => req.method() === "POST" && req.url().endsWith(`/api/v1/folders`),
  )
  await field.press("Enter")
  expect((await request).postDataJSON()).toMatchObject({ parent_id: root })
  await expect(form).toHaveCount(0)
  const child = sidebar.getByRole("link", { name: "访谈", exact: true })
  await expect(child).toBeVisible()
  const toggle = sidebar.getByRole("button", { name: "调研", exact: true })
  await addFolder("访谈")
  await field.fill("取消的文件夹")
  await toggle.click()
  await expect(child).toBeHidden()
  await toggle.click()
  await expect(child).toBeVisible()
  await expect(form).toHaveCount(0)
  await expect(page).toHaveURL(url)
  await expect(body).toHaveText("记录今天的进展")
})

test("目录草稿就地命名，首次保存不打断输入，回车后继续写正文", async ({
  page,
}, testInfo) => {
  const create = await directoryCreator(page)
  const rootFolder = await create("folders", { name: "随笔集" })
  const childFolder = await create("folders", {
    parent_id: rootFolder,
    name: "春天",
  })
  await page.goto("/records")
  const sidebar = page.locator('[data-sidebar="sidebar"]')
  const field = sidebar.getByRole("textbox", { name: "新笔记名称" })
  const title = page.getByRole("textbox", { name: "标题", exact: true })
  const body = page.locator(".tiptap")
  const posts: unknown[] = []
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      request.url().endsWith("/api/v1/contents")
    )
      posts.push(request.postDataJSON())
  })
  await sidebar
    .getByRole("button", { name: "在「随笔集」下新建", exact: true })
    .click()
  await page.getByRole("menuitem", { name: "新建笔记", exact: true }).click()
  await expect(field).toBeFocused()
  await expect(field).toHaveAttribute("placeholder", "新建笔记")
  await expect(title).toBeEmpty()
  await expect(
    sidebar.getByRole("button", { name: "随笔集", exact: true }),
  ).toHaveAttribute("aria-expanded", "true")
  await sidebar.getByRole("link", { name: "全部记录", exact: true }).click()
  await expect(field).toHaveCount(0)
  expect(posts).toHaveLength(0)

  await sidebar
    .getByRole("button", { name: "在「春天」下新建", exact: true })
    .click()
  await page.getByRole("menuitem", { name: "新建笔记", exact: true }).click()
  await expect(field).toBeFocused()
  await expect(sidebar.locator('[data-active="true"]')).toHaveCount(1)
  if (process.env.LUMA_VISUAL_CHECK)
    await page.screenshot({ path: testInfo.outputPath("draft.png") })
  await title.fill("第一场雨")
  await expect(field).toHaveValue("第一场雨")
  await field.fill("春雨")
  await expect(title).toHaveText("春雨")
  await field.dispatchEvent("keydown", { key: "Enter", isComposing: true })
  await expect(field).toBeFocused()
  const refreshed = page.waitForResponse("**/api/v1/contents/outline")
  await field.press("ControlOrMeta+s")
  await refreshed
  await expect(field).toBeFocused()
  await expect(
    sidebar.getByRole("link", { name: "打开笔记「春雨」" }),
  ).toHaveCount(0)
  await field.press("End")
  await page.keyboard.insertText("日记")
  await field.press("Enter")
  await expect(body).toBeFocused()
  await expect(field).toHaveValue("春雨日记")
  await page.keyboard.insertText("雨声")
  await page.keyboard.press("ControlOrMeta+s")
  const link = sidebar.getByRole("link", { name: "打开笔记「春雨日记」" })
  await expect(link).toHaveCount(1)
  await expect(field).toHaveCount(0)
  expect(posts).toEqual([
    expect.objectContaining({
      title: "春雨",
      folder_id: childFolder,
    }),
  ])
  await page.reload()
  await expect(title).toHaveText("春雨日记")
  await expect(body).toHaveText("雨声")
  await expect(link).toBeVisible()
})

test("目录内嵌直属列表，只有从全部记录打开笔记才保留中栏", async ({
  page,
}, testInfo) => {
  const create = await directoryCreator(page)
  const rootFolder = await create("folders", { name: "读书笔记" })
  const childFolder = await create("folders", {
    parent_id: rootFolder,
    name: "小说",
  })
  await create("contents", { title: "书目", folder_id: rootFolder })
  const location = { folder_id: childFolder }
  const parent = await create("contents", { title: "长篇", ...location })
  const child = await create("contents", {
    title: "第一章",
    ...location,
    parent_note_id: parent,
  })

  await page.goto(`/f/${rootFolder}`)
  const sidebar = page.locator('[data-sidebar="sidebar"]')
  const pane = page.getByRole("complementary", { name: "记录列表" })
  const directory = page.getByRole("region", { name: "记录列表" })
  const title = page.getByRole("textbox", { name: "标题", exact: true })
  const open = (name: string) =>
    sidebar.getByRole("link", { name: `打开笔记「${name}」` }).click()
  const expectDirectory = async (name: string) => {
    await expect(directory.getByRole("link")).toHaveCount(1)
    await expect(directory.getByRole("link")).toHaveAccessibleName(name)
    await expect(pane).toHaveCount(0)
  }
  const expectEditor = async (name: string) => {
    await expect(title).toHaveText(name)
    await expect(page.getByRole("region", { name: "子笔记" })).toHaveCount(0)
    await expect(
      page.locator(".note-editor").getByRole("button", { name: /下新建笔记/ }),
    ).toHaveCount(0)
    await expect(pane).toHaveCount(0)
    await expect(directory).toHaveCount(0)
  }
  await expectDirectory("书目")
  if (process.env.LUMA_VISUAL_CHECK)
    await page.screenshot({ path: testInfo.outputPath("directory.png") })
  await page.getByRole("main").getByRole("link", { name: "小说" }).click()
  await expectDirectory("长篇")
  await directory.getByRole("button", { name: "按最早编辑排序" }).click()
  await expect(
    directory.getByRole("button", { name: "按最近编辑排序" }),
  ).toBeVisible()
  await directory.getByRole("link", { name: "长篇" }).click()
  await expectEditor("长篇")
  await expect(page).toHaveURL(`/n/${parent}`)
  await open("书目")
  await expectEditor("书目")
  await open("长篇")
  await expectEditor("长篇")
  await sidebar.getByRole("button", { name: "长篇", exact: true }).click()
  await open("第一章")
  await expectEditor("第一章")
  await expect(page).toHaveURL(`/n/${child}`)
  const queries: string[] = []
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/v1/contents")
      queries.push(request.url())
  })
  await page.reload()
  await expectEditor("第一章")
  await page.goto("/")
  await expectEditor("第一章")
  await page
    .getByRole("navigation", { name: "目录路径" })
    .getByRole("link", { name: "长篇" })
    .click()
  await expectEditor("长篇")
  const toggle = sidebar.getByRole("button", { name: "长篇", exact: true })
  await expect(toggle).toHaveAttribute("aria-expanded", "true")
  await toggle.click()
  await expect(
    sidebar.getByRole("link", { name: "打开笔记「第一章」" }),
  ).toHaveCount(0)
  await toggle.click()
  await open("第一章")
  await expectEditor("第一章")
  expect(queries).toEqual([])
  if (process.env.LUMA_VISUAL_CHECK)
    await page.screenshot({ path: testInfo.outputPath("directory-note.png") })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole("link", { name: "返回列表" }).click()
  await expect(page.getByRole("heading", { name: "小说" })).toBeVisible()
  await expectDirectory("长篇")
  await page.setViewportSize({ width: 1280, height: 800 })
  await sidebar.getByRole("link", { name: "全部记录", exact: true }).click()
  await pane.getByRole("link", { name: "第一章", exact: true }).click()
  await expect(title).toHaveText("第一章")
  await expect(page).toHaveURL(`/n/${child}`)
  await page.reload()
  await expect(pane.getByRole("heading", { name: "全部记录" })).toBeVisible()
  await expect(pane.getByRole("link", { name: "书目" })).toBeVisible()
  await page.goto("/")
  await expect(title).toHaveText("第一章")
  await expect(pane).toBeVisible()
  const selected = sidebar.locator(
    '[data-sidebar="menu-button"][data-active="true"]',
  )
  await expect(
    sidebar.getByRole("link", { name: "打开笔记「第一章」" }),
  ).toBeVisible()
  await expect(selected).toHaveAccessibleName("全部记录")
  await open("第一章")
  await expectEditor("第一章")
  await expect(selected).toHaveAccessibleName("打开笔记「第一章」")
  await page.goBack()
  await expect(page).toHaveURL(`/n/${child}`)
  await expect(pane).toBeVisible()
  await page.goForward()
  await expectEditor("第一章")
  await page.goto(`/n/${parent}`)
  await expectEditor("长篇")
})

test("目录整行高亮对齐，悬停其他层级时保留选中行", async ({
  page,
}, testInfo) => {
  const create = await directoryCreator(page)
  const rootFolder = await create("folders", {
    name: "测试文档",
    icon: { kind: "emoji", value: "😆" },
  })
  const childFolder = await create("folders", {
    parent_id: rootFolder,
    name: "前端开发",
    icon: { kind: "emoji", value: "🤔" },
  })
  const location = { folder_id: childFolder }
  const note = await create("contents", { title: "React", ...location })
  const child = await create("contents", {
    title: "新建 note",
    ...location,
    parent_note_id: note,
  })
  await page.goto(`/n/${child}`)
  const sidebar = page.locator('[data-sidebar="sidebar"]')
  const group = sidebar
    .locator('[data-sidebar="group"]')
    .filter({ hasText: "测试文档" })
  const row = (name: string) =>
    group.locator(".directory-row").filter({ hasText: name })
  const parent = row("React")
  const link = parent.getByRole("link")
  await link.click()
  await expect(link).toHaveAttribute("data-active", "true")
  await page.mouse.move(500, 300)
  const transparent = "rgba(0, 0, 0, 0)"
  await expect(parent).not.toHaveCSS("background-color", transparent)
  await expect(link).toHaveCSS("background-color", transparent)
  const bounds = await sidebar.boundingBox()
  let previousBottom: number | undefined
  for (const name of ["测试文档", "前端开发", "React", "新建 note"]) {
    await expect(row(name)).toBeVisible()
    await expect(row(name).getByRole("link")).toHaveCSS("padding-block", "5px")
    await expect(row(name)).toHaveCSS("border-radius", "10px")
    const box = await row(name).boundingBox()
    expect(box).toMatchObject({
      height: 30,
      x: bounds!.x + 8,
      width: bounds!.width - 16,
    })
    if (previousBottom !== undefined) expect(box!.y - previousBottom).toBe(3)
    previousBottom = box!.y + box!.height
  }
  if (process.env.LUMA_VISUAL_CHECK) {
    await group.screenshot({
      path: testInfo.outputPath("sidebar-row.png"),
      animations: "disabled",
    })
  }
  const active = await parent.evaluate(
    (el) => getComputedStyle(el).backgroundColor,
  )
  const other = row("前端开发")
  await other.getByRole("button", { name: "前端开发", exact: true }).hover()
  await expect(other).not.toHaveCSS("background-color", transparent)
  await expect(other).not.toHaveCSS("background-color", active)
  await expect(parent).toHaveCSS("background-color", active)
  await other.getByRole("link").click()
  await expect(other).toHaveCSS("background-color", active)
  await expect(parent).toHaveCSS("background-color", transparent)
  await page.mouse.move(500, 300)
  await page.evaluate(() => document.documentElement.classList.add("dark"))
  await expect(other).not.toHaveCSS("background-color", transparent)
  await expect(other).not.toHaveCSS("background-color", active)
  await expect(other.getByRole("link")).toHaveCSS(
    "background-color",
    transparent,
  )
  if (process.env.LUMA_VISUAL_CHECK) {
    await group.screenshot({
      path: testInfo.outputPath("sidebar-dark.png"),
      animations: "disabled",
    })
  }
})

async function moveFromHeader(page: Page) {
  const header = page.locator(".studio-header")
  await expect(header.locator(".placement-button")).toHaveCount(0)
  await header.getByRole("button", { name: /的更多操作$/ }).click()
  await page.getByRole("menuitem", { name: "移动到" }).click()
  await expect(
    page.locator(".place-picker").getByRole("searchbox"),
  ).toBeFocused()
}

test("有归属的空白草稿从顶栏菜单改目录，路径只保留自定义图标", async ({
  page,
}) => {
  const create = await directoryCreator(page)
  const parent = await create("folders", { name: "技术学习" })
  await create("folders", {
    name: "脚本练习",
    parent_id: parent,
    icon: { kind: "emoji", value: "🐍" },
  })
  const posts: string[] = []
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      request.url().endsWith("/api/v1/contents")
    )
      posts.push(request.url())
  })
  await openNewNote(page)
  await page.getByRole("button", { name: "选择目录" }).click()
  await page
    .locator(".place-option")
    .getByText("技术学习", { exact: true })
    .click()
  const path = page.getByRole("navigation", { name: "目录路径" })
  await expect(path).toHaveText("技术学习/新建笔记")
  await moveFromHeader(page)
  await page
    .locator(".place-option")
    .getByText("脚本练习", { exact: true })
    .click()
  await expect(path).toHaveText("技术学习/🐍脚本练习/新建笔记")
  await expect(path.locator("svg")).toHaveCount(0)
  await expect(path.getByRole("link")).toHaveCount(2)
  await page.setViewportSize({ width: 390, height: 844 })
  await moveFromHeader(page)
  await page
    .locator(".place-picker")
    .getByRole("button", { name: "未归类" })
    .click()
  await expect(page.getByRole("button", { name: "选择目录" })).toBeVisible()
  await expect(path).toHaveCount(0)
  expect(posts).toEqual([])
})

test("整理笔记时保留原文、层级和身份，拖出文件夹后可撤销", async ({
  page,
}, testInfo) => {
  const headers = await loginForNoteTest(page)
  await openNewNote(page)
  const title = page.getByRole("textbox", { name: "标题", exact: true })
  const body = page.locator(".tiptap")
  const path = page.getByRole("navigation", { name: "目录路径" })
  const picker = page.locator(".place-picker")
  const loose = page.getByRole("link", { name: "未归类", exact: true })
  const row = (name: string) =>
    page.locator(".notes-pane").getByRole("link", { name, exact: true })
  const create = async (name: string, text: string) => {
    const post = page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/v1/contents") && r.request().method() === "POST",
    )
    await title.fill(name)
    await body.fill(text)
    await page.keyboard.press("ControlOrMeta+s")
    const response = await post
    expect(response.status()).toBe(201)
    return response.json()
  }
  await page.getByRole("button", { name: "选择目录" }).click()
  await picker.getByRole("button", { name: "新建文件夹" }).click()
  const inline = page.getByRole("form", { name: "新建文件夹" })
  const field = inline.getByRole("textbox", { name: "名称" })
  await expect(field).toBeFocused()
  await field.fill("工作手记")
  if (process.env.LUMA_VISUAL_CHECK)
    await page.screenshot({
      path: testInfo.outputPath("new-folder.png"),
      animations: "disabled",
    })
  await field.press("Enter")
  await expect(path).toContainText("工作手记")
  const root = await create("研究日志", "整理实验记录")
  expect(root.folder_id).toBeTruthy()
  await page
    .locator('[data-sidebar="sidebar"]')
    .getByRole("button", { name: "在「研究日志」下新建笔记" })
    .click()
  await expect(title).toBeEmpty()
  await expect(page.getByRole("textbox", { name: "新笔记名称" })).toBeFocused()
  const child = await create("走访提纲", "先听用户讲")
  expect(child.parent_note_id).toBe(root.id)
  await expect(
    page.getByRole("link", { name: "打开笔记「走访提纲」" }),
  ).toBeVisible()
  await expect(path).toHaveText("工作手记/研究日志/走访提纲")
  await expect(path.locator("svg")).toHaveCount(0)
  if (process.env.LUMA_VISUAL_CHECK)
    await page.screenshot({ path: testInfo.outputPath("tree.png") })
  await moveFromHeader(page)
  await picker.getByRole("button", { name: "未归类" }).click()
  await expect(page.getByRole("button", { name: "选择目录" })).toBeVisible()
  await expect(page.locator(".notes-pane")).toHaveCount(0)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole("link", { name: "返回列表" }).click()
  await expect(page.getByRole("heading", { name: "工作手记" })).toBeVisible()
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.getByRole("link", { name: "全部记录", exact: true }).click()
  await expect(row("走访提纲")).toContainText("未归类")
  await expect(
    page.getByRole("button", { name: "工作手记", exact: true }),
  ).toHaveAttribute("aria-expanded", "true")
  await expect(
    page.getByRole("link", { name: "打开笔记「研究日志」" }),
  ).toBeVisible()
  await row("走访提纲").click()
  await expect(body).toHaveText("先听用户讲")
  await body.fill("现场新增的内容")
  await row("走访提纲").dragTo(
    page.getByRole("link", { name: "打开笔记「研究日志」" }),
  )
  await expect(path).toContainText("研究日志")
  await expect(body).toHaveText("现场新增的内容")
  await page.keyboard.press("ControlOrMeta+s")
  await row("研究日志").dragTo(loose)
  await expect(row("走访提纲")).toContainText("未归类")
  await page
    .locator("[data-sonner-toast]")
    .getByRole("button", { name: "撤销" })
    .click()
  await expect(path.getByRole("link")).toHaveText(["工作手记", "研究日志"])
  await expect(row("研究日志")).toContainText("工作手记")
  await expect(row("走访提纲")).toContainText("工作手记 / 研究日志")
  await page.reload()
  await expect(body).toHaveText("现场新增的内容")
  await expect(path).toContainText("研究日志")
  await expect(row("走访提纲")).toContainText("工作手记 / 研究日志")
  await path.getByRole("link", { name: "研究日志" }).click()
  await expect(body).toHaveText("整理实验记录")
  await expect(page.getByRole("region", { name: "子笔记" })).toHaveCount(0)
  await expect(
    page
      .locator('[data-sidebar="sidebar"]')
      .getByRole("link", { name: "打开笔记「走访提纲」" }),
  ).toBeVisible()
  await row("研究日志").click({ button: "right" })
  await page.getByRole("menuitem", { name: "移动到" }).click()
  await expect(picker.getByRole("button", { name: "走访提纲" })).toHaveCount(0)
  await picker.getByRole("button", { name: "未归类" }).click()
  await expect(row("研究日志")).toContainText("未归类")
  await loose.click()
  await expect(row("走访提纲")).toBeVisible()
  await row("走访提纲").click()
  await expect(body).toHaveText("现场新增的内容")
  await expect(page.getByRole("heading", { name: "未归类" })).toBeVisible()
  await page.reload()
  await expect(page.getByRole("heading", { name: "未归类" })).toBeVisible()
  const result = await page.request.get(`${api}/api/v1/contents/${child.id}`, {
    headers,
  })
  expect(await result.json()).toMatchObject({
    parent_note_id: root.id,
    folder_id: null,
    version: 2,
  })
})

test("首次保存未返回时选择父笔记，不重复创建或覆盖继续输入的正文", async ({
  page,
}, testInfo) => {
  const headers = await loginForNoteTest(page)
  const rootFolder = await page.request.post(`${api}/api/v1/folders`, {
    headers,
    data: { request_id: crypto.randomUUID(), name: "旅行见闻" },
  })
  const sid = (await rootFolder.json()).id
  const parent = await page.request.post(`${api}/api/v1/contents`, {
    headers,
    data: {
      request_id: crypto.randomUUID(),
      title: "山间小径",
      folder_id: sid,
    },
  })
  const pid = (await parent.json()).id
  await page.setViewportSize({ width: 360, height: 780 })
  await page.goto(`/?draft=${crypto.randomUUID()}`)
  let release!: () => void
  const hold = new Promise<void>((resolve) => {
    release = resolve
  })
  let count = 0
  await page.route("**/api/v1/contents", async (route) => {
    if (route.request().method() !== "POST") return route.continue()
    count++
    const response = await route.fetch()
    await hold
    await route.fulfill({ response })
  })
  const body = page.locator(".tiptap")
  await body.fill("开始记录")
  await page.keyboard.press("ControlOrMeta+s")
  await expect.poll(() => count).toBe(1)
  await body.fill("输入没有中断")
  await page.getByRole("button", { name: "选择目录" }).click()
  const search = page.locator(".place-picker").getByRole("searchbox")
  await search.fill("山间小径")
  if (process.env.LUMA_VISUAL_CHECK)
    await page.screenshot({ path: testInfo.outputPath("mobile.png") })
  await expect(page.locator(".place-option")).toContainText("山间小径")
  const moved = page.waitForResponse(
    (r) => r.url().endsWith("/location") && r.request().method() === "PATCH",
  )
  await search.press("Enter")
  release()
  const note = await (await moved).json()
  expect(note).toMatchObject({ parent_note_id: pid, folder_id: sid })
  await expect(body).toHaveText("输入没有中断")
  await expect
    .poll(
      async () =>
        (
          await (
            await page.request.get(`${api}/api/v1/contents/${note.id}`, {
              headers,
            })
          ).json()
        ).version,
    )
    .toBe(2)
  expect(count).toBe(1)
  await page.reload()
  await expect(body).toHaveText("输入没有中断")
  await expect(
    page.getByRole("navigation", { name: "目录路径" }),
  ).toContainText("山间小径")
})

test("手机从笔记位置转到左侧新建文件夹，重名可更正并返回原文", async ({
  page,
}) => {
  const headers = await loginForNoteTest(page)
  const name = "散步随记"
  const rootFolder = await page.request.post(`${api}/api/v1/folders`, {
    headers,
    data: { request_id: crypto.randomUUID(), name },
  })
  expect(rootFolder.ok()).toBeTruthy()
  await page.setViewportSize({ width: 360, height: 780 })
  await page.goto(`/?draft=${crypto.randomUUID()}`)
  const body = page.locator(".tiptap")
  await body.fill("河边的银杏")
  await page.keyboard.press("ControlOrMeta+s")
  await expect(
    page.getByRole("status").filter({ hasText: "已保存" }),
  ).toBeVisible()
  await page.getByRole("button", { name: "选择目录" }).click()
  await page
    .locator(".place-picker")
    .getByRole("button", { name: "新建文件夹" })
    .click()
  const form = page.getByRole("form", { name: "新建文件夹" })
  const field = form.getByRole("textbox")
  await expect(field).toBeFocused()
  await field.fill(name)
  await field.press("Enter")
  await expect(form.getByRole("alert")).toContainText("已存在")
  await expect(field).toHaveValue(name)
  await field.fill("城市漫步")
  await field.press("Enter")
  await expect(form).toHaveCount(0)
  await expect(
    page.getByRole("navigation", { name: "目录路径" }),
  ).toContainText("城市漫步")
  await expect(body).toHaveText("河边的银杏")
  await page.reload()
  await expect(
    page.getByRole("navigation", { name: "目录路径" }),
  ).toContainText("城市漫步")
})

test("位置冲突后显示最新目录，保留输入，重选后可从未归类找回", async ({
  page,
}) => {
  const headers = await loginForNoteTest(page)
  const createFolder = async (name: string) => {
    const response = await page.request.post(`${api}/api/v1/folders`, {
      headers,
      data: { name, request_id: crypto.randomUUID() },
    })
    expect(response.ok()).toBeTruthy()
    return (await response.json()).id
  }
  const sid = await createFolder("外部整理")
  await createFolder("计划归档")
  const created = await page.request.post(`${api}/api/v1/contents`, {
    headers,
    data: { title: "冲突保护", request_id: crypto.randomUUID() },
  })
  const note = await created.json()
  await page.goto(`/n/${note.id}`)
  await expect(
    page.getByRole("textbox", { name: "标题", exact: true }),
  ).toHaveText("冲突保护")
  const picker = page.locator(".place-picker")
  await page.getByRole("button", { name: "选择目录" }).click()
  await expect(picker.getByRole("button", { name: "计划归档" })).toBeVisible()
  const remote = await page.request.patch(
    `${api}/api/v1/contents/${note.id}/location`,
    {
      headers,
      data: {
        folder_id: sid,
        parent_note_id: null,
        expected_location_version: note.location_version,
      },
    },
  )
  expect(remote.ok()).toBeTruthy()
  await page.keyboard.press("Escape")
  const body = page.locator(".tiptap")
  await body.fill("还在输入")
  await page.getByRole("button", { name: "选择目录" }).click()
  await picker.getByRole("button", { name: "计划归档" }).click()
  await expect(page.getByText("笔记位置已变更，请重新选择。")).toBeVisible()
  await expect(
    page.getByRole("navigation", { name: "目录路径" }),
  ).toContainText("外部整理")
  await expect(body).toHaveText("还在输入")
  await moveFromHeader(page)
  await picker.getByRole("button", { name: "未归类" }).click()
  await expect(page.getByRole("button", { name: "选择目录" })).toBeVisible()
  await page.getByRole("link", { name: "未归类", exact: true }).click()
  await expect(
    page.getByRole("link", { name: "冲突保护", exact: true }),
  ).toContainText("还在输入")
})

test("目录行内重命名子笔记可取消、处理冲突和清空标题，不切换正文", async ({
  page,
}) => {
  const create = await directoryCreator(page)
  const folder_id = await create("folders", { name: "名称测试" })
  const parent = await create("contents", { title: "编辑中的笔记", folder_id })
  const child = await create("contents", {
    title: "子笔记原名",
    folder_id,
    parent_note_id: parent,
    body: {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "保留子笔记正文" }],
        },
      ],
    },
  })
  await page.goto(`/n/${parent}`)
  const sidebar = page.locator('[data-sidebar="sidebar"]')
  const field = sidebar
    .getByRole("form", { name: "重命名" })
    .getByRole("textbox")
  const link = (name: string) =>
    sidebar.getByRole("link", { name: `打开笔记「${name}」` })
  const rename = async (name: string) => {
    await link(name).click({ button: "right" })
    await page.getByRole("menuitem", { name: "重命名" }).click()
    await expect(field).toBeFocused()
    await expect(field).toHaveValue(name)
  }
  await sidebar
    .getByRole("button", { name: "编辑中的笔记", exact: true })
    .click()
  const body = page.locator(".tiptap")
  await body.fill("继续写父笔记")
  await rename("子笔记原名")
  await field.fill("放弃改名")
  await field.press("Escape")
  await rename("子笔记原名")
  await page.route(`**/api/v1/contents/${child}`, async (route) => {
    if (route.request().method() !== "PATCH") return route.continue()
    return route.fulfill({ status: 409, json: { code: "version_conflict" } })
  })
  await field.fill("冲突草稿")
  await field.press("Enter")
  await expect(sidebar.getByRole("alert")).toBeVisible()
  await expect(field).toHaveValue("冲突草稿")
  await field.press("Escape")
  await page.unroute(`**/api/v1/contents/${child}`)
  await rename("子笔记原名")
  await field.fill("子笔记新名")
  await field.blur()
  await expect(link("子笔记新名")).toBeVisible()
  await expect(body).toHaveText("继续写父笔记")
  await expect(page).toHaveURL(new RegExp(parent))
  await rename("子笔记新名")
  await field.fill("")
  await field.press("Enter")
  await link("新建 note").click()
  await expect(page).toHaveURL(new RegExp(child))
  await expect(body).toHaveText("保留子笔记正文")
  await page.reload()
  await expect(body).toHaveText("保留子笔记正文")
  await expect(
    page.getByRole("textbox", { name: "标题", exact: true }),
  ).toBeEmpty()
})

test("手机长按笔记在目录抽屉内改名", async ({ page }) => {
  const create = await directoryCreator(page)
  const rootFolder = await create("folders", { name: "手机随记" })
  await create("contents", { title: "车站", folder_id: rootFolder })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`/f/${rootFolder}`)
  await page.getByRole("button", { name: "展开或收起目录" }).click()
  await page.getByRole("button", { name: "手机随记", exact: true }).click()
  const link = page
    .locator('[data-sidebar="sidebar"]')
    .getByText("车站", { exact: true })
  await link.dispatchEvent("pointerdown", {
    pointerType: "touch",
    button: 0,
    isPrimary: true,
  })
  const item = page.getByRole("menuitem", { name: "重命名" })
  await expect(item).toBeVisible()
  await link.dispatchEvent("pointerup", { pointerType: "touch" })
  await item.click()
  const field = page.getByRole("form", { name: "重命名" }).getByRole("textbox")
  await expect(field).toBeFocused()
  await field.fill("北站")
  await field.press("Enter")
  await expect(
    page.getByRole("link", { name: "打开笔记「北站」" }),
  ).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(
    page.getByRole("main").getByRole("link", { name: "北站" }),
  ).toBeVisible()
})

test("管理菜单可重命名笔记，文件夹可跨层移动且排除自身和后代", async ({
  page,
}) => {
  const create = await directoryCreator(page)
  const rootFolder = await create("folders", { name: "设计笔记" })
  await create("folders", { name: "另一个顶层文件夹" })
  const childFolder = await create("folders", {
    parent_id: rootFolder,
    name: "案例",
  })
  await create("folders", {
    name: "网页",
    parent_id: childFolder,
  })
  await create("folders", { parent_id: rootFolder, name: "归类" })
  const note = await create("contents", {
    title: "草图",
    folder_id: childFolder,
  })
  await page.goto(`/n/${note}`)
  const sidebar = page.locator('[data-sidebar="sidebar"]')
  const title = page.getByRole("textbox", { name: "标题", exact: true })
  await expect(title).toHaveText("草图")
  await page.locator(".tiptap").fill("改名前的正文")
  await sidebar
    .getByRole("link", { name: "打开笔记「草图」" })
    .click({ button: "right" })
  await page.getByRole("menuitem", { name: "重命名" }).click()
  const field = sidebar
    .getByRole("form", { name: "重命名" })
    .getByRole("textbox")
  await expect(field).toBeFocused()
  await expect(field).toHaveValue("草图")
  await field.fill("产品草图")
  await field.press("Enter")
  await expect(title).toHaveText("产品草图")
  await expect(
    sidebar.getByRole("link", { name: "打开笔记「产品草图」" }),
  ).toBeVisible()
  await sidebar
    .getByRole("link", { name: "案例", exact: true })
    .click({ button: "right" })
  await page.getByRole("menuitem", { name: "移动到" }).click()
  const picker = page.locator(".place-picker")
  await expect(picker).toBeVisible()
  await expect(
    picker.getByRole("button", { name: /案例|网页|产品草图/ }),
  ).toHaveCount(0)
  await expect(
    picker.getByRole("button", { name: "另一个顶层文件夹" }),
  ).toBeVisible()
  await picker.getByRole("button", { name: "归类", exact: true }).click()
  await expect(
    page.getByRole("navigation", { name: "目录路径" }),
  ).toContainText("归类")
  await page.reload()
  await expect(title).toHaveText("产品草图")
  await expect(page.locator(".tiptap")).toHaveText("改名前的正文")
  await expect(
    page.getByRole("navigation", { name: "目录路径" }),
  ).toContainText("归类")
})

test("原生代码块直接编辑、切换语言并保存高亮", async ({ page }) => {
  const create = await directoryCreator(page)
  const id = await create("contents", {
    title: "原生高亮",
    body: {
      type: "doc",
      content: [
        { type: "codeBlock", content: [{ type: "text", text: "print" }] },
      ],
    },
  })
  await page.goto(`/n/${id}`)
  const code = page.locator(".native-code pre code")
  await expect(code).toBeEditable()
  const language = page.getByRole("button", { name: "代码语言" })
  await language.click()
  await page.getByRole("menuitemradio", { name: "Python" }).click()
  await code.click()
  await page.keyboard.press("End")
  await page.keyboard.insertText("(42)")
  await expect(code.locator("span").filter({ hasText: /^42$/ })).toBeVisible()
  await expect(page.locator(".cm-editor")).toHaveCount(0)
  await page.keyboard.press("ControlOrMeta+s")
  await expect(
    page.getByRole("status").filter({ hasText: /^已保存$/ }),
  ).toBeVisible()
  await page.reload()
  await expect(language).toHaveText("Python")
  await expect(code).toHaveText("print(42)")
  await expect(code.locator("span").filter({ hasText: /^42$/ })).toBeVisible()
})
