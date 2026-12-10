import type { Page } from "@playwright/test"
import { firstSuperuser, firstSuperuserPassword } from "./config"
import { expect, test } from "./fixtures"

test.use({ authenticated: false })

const api = process.env.VITE_API_URL

async function loginForNoteTest(page: Page) {
  await page.addInitScript(() => localStorage.setItem("luma-language", "zh-CN"))
  const token = await page.request.post(`${api}/api/v1/login/access-token`, {
    headers: { Origin: process.env.PLAYWRIGHT_BASE_URL! },
    form: { username: firstSuperuser, password: firstSuperuserPassword },
  })
  expect(token.ok()).toBeTruthy()
  return { Authorization: `Bearer ${(await token.json()).access_token}` }
}

test("分类笔记自动保存，刷新后从目录重新打开", async ({ page }) => {
  const headers = await loginForNoteTest(page)
  const space = await page.request.post(`${api}/api/v1/spaces`, {
    headers,
    data: { request_id: crypto.randomUUID(), name: "保存验收空间" },
  })
  expect(space.ok()).toBeTruthy()
  const sid = (await space.json()).id
  const category = await page.request.post(
    `${api}/api/v1/spaces/${sid}/categories`,
    {
      headers,
      data: { request_id: crypto.randomUUID(), name: "保存验收分类" },
    },
  )
  expect(category.ok()).toBeTruthy()
  const cid = (await category.json()).id
  await page.goto(`/records?space=${sid}&category=${cid}`)
  await page.getByRole("main").getByRole("link", { name: "新建笔记" }).click()
  const title = page.locator('[data-placeholder][role="textbox"]')
  const body = page.locator(".tiptap")
  await title.fill("分类格式验收")
  await body.fill("## 章节标题")
  await body.press("Space")
  // Use supported Markdown input rules through actual keyboard events.
  await body.fill("")
  await body.pressSequentially("## ")
  await body.pressSequentially("章节标题")
  await body.press("Enter")
  await body.press("Control+b")
  await body.pressSequentially("加粗正文")
  await body.press("Control+b")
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
  ).toContainText("保存验收分类")
  const savedAt = await header.locator("time").getAttribute("datetime")
  expect(savedAt).toBeTruthy()
  await page.goto(`/records?space=${sid}&category=${cid}`)
  await page.reload()
  await page.getByRole("link", { name: "分类格式验收", exact: true }).click()
  await expect(
    header.getByRole("link", { name: "保存验收空间", exact: true }),
  ).toBeVisible()
  await expect(
    header.getByRole("link", { name: "保存验收分类", exact: true }),
  ).toBeVisible()
  await expect(header.locator('[aria-current="page"]')).toHaveText(
    "分类格式验收",
  )
  await expect(header.locator("time")).toHaveAttribute("datetime", savedAt!)
  await expect(title).toHaveText("分类格式验收")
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

test("无归属笔记从全部记录重开，失败重试保留草稿和修改时间", async ({
  page,
}) => {
  await loginForNoteTest(page)
  await page.goto("/")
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
  expect(initial).toMatchObject({ space_id: null, category_id: null })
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
