import { firstSuperuser, firstSuperuserPassword } from "./config"
import { expect, test } from "./fixtures"

test("自动保存和快捷键，分类重新打开继续编辑", async ({ page }) => {
  const api = process.env.VITE_API_URL
  const token = await page.request.post(`${api}/api/v1/login/access-token`, {
    headers: { Origin: process.env.PLAYWRIGHT_BASE_URL! },
    form: { username: firstSuperuser, password: firstSuperuserPassword },
  })
  const headers = {
    Authorization: `Bearer ${(await token.json()).access_token}`,
  }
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
  await page.keyboard.press("Control+s")
  await expect(
    page.getByRole("status").filter({ hasText: /^已保存$/ }),
  ).toBeVisible()
  await expect(title).toHaveAttribute("contenteditable", "plaintext-only")
  await expect(body).toHaveAttribute("contenteditable", "true")
  await expect(
    page.getByRole("button", { name: "保存", exact: true }),
  ).toHaveCount(0)
  await page.goto(`/records?space=${sid}&category=${cid}`)
  await page.getByRole("link", { name: "分类格式验收", exact: true }).click()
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
