import type { Locator, Page } from "@playwright/test"
import { expect, test } from "./fixtures"
import { directoryCreator } from "./utils/notes"

test.use({ authenticated: false })

async function remove(page: Page, row: Locator) {
  await row.click({ button: "right" })
  await page.getByRole("menuitem", { name: "删除", exact: true }).click()
  const dialog = page.getByRole("dialog")
  await expect(dialog).toBeVisible()
  return dialog
}

async function openTrash(page: Page) {
  await page.getByTestId("user-menu").click()
  await page.getByRole("menuitem", { name: "回收站" }).click()
  await expect(page.getByRole("heading", { name: "回收站" })).toBeVisible()
}

test("笔记删除先保存，恢复原文，永久删除前可取消，空文件夹可删除", async ({
  page,
}, testInfo) => {
  const create = await directoryCreator(page)
  const rootFolder = await create("folders", { name: "归档测试" })
  const childFolder = await create("folders", {
    parent_id: rootFolder,
    name: "周报",
  })
  const title = "待整理的周报"
  const id = await create("contents", {
    title,
    folder_id: childFolder,
  })
  await page.goto(`/n/${id}`)
  const sidebar = page.locator('[data-sidebar="sidebar"]')
  const body = page.locator(".tiptap")
  await body.fill("本周更新")
  const link = sidebar.getByRole("link", { name: `打开笔记「${title}」` })
  const dialog = await remove(page, link)
  await dialog.getByRole("button", { name: "移入回收站" }).click()
  await expect(dialog).toHaveCount(0)
  await expect(link).toHaveCount(0)
  await expect(
    page.getByRole("link", { name: title, exact: true }),
  ).toHaveCount(0)
  const childLink = sidebar.getByRole("link", { name: "周报", exact: true })
  await remove(page, childLink)
  await dialog.getByRole("button", { name: "删除", exact: true }).click()
  await expect(dialog.getByRole("alert")).toContainText("回收站")
  await dialog.getByRole("button", { name: "取消" }).click()
  await openTrash(page)
  const row = page
    .getByRole("region", { name: "回收站" })
    .getByRole("listitem")
    .filter({ hasText: title })
  await expect(row).toContainText("恢复到 归档测试 / 周报")
  if (process.env.LUMA_VISUAL_CHECK)
    await page.screenshot({
      path: testInfo.outputPath("trash.png"),
      animations: "disabled",
    })
  await row.getByRole("button", { name: "恢复" }).click()
  await expect(row).toHaveCount(0)
  await link.click()
  await expect(body).toHaveText("本周更新")
  await page
    .getByRole("button", { name: `${title}的更多操作`, exact: true })
    .click()
  await page.getByRole("menuitem", { name: "删除" }).click()
  await dialog.getByRole("button", { name: "移入回收站" }).click()
  await expect(dialog).toHaveCount(0)
  await openTrash(page)
  await row.getByRole("button", { name: "永久删除" }).click()
  await expect(dialog).toContainText("无法恢复")
  await dialog.getByRole("button", { name: "取消" }).click()
  await row.getByRole("button", { name: "永久删除" }).click()
  await dialog.getByRole("button", { name: "永久删除" }).click()
  await expect(row).toHaveCount(0)
  await childLink.click()
  await remove(page, childLink)
  await dialog.getByRole("button", { name: "删除", exact: true }).click()
  await expect(childLink).toHaveCount(0)
  await expect(
    page.getByRole("heading", { name: "归档测试", exact: true }),
  ).toBeVisible()
  const rootLink = sidebar.getByRole("link", { name: "归档测试", exact: true })
  await remove(page, rootLink)
  await dialog.getByRole("button", { name: "删除", exact: true }).click()
  await expect(rootLink).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole("link", { name: "全部记录" })).toBeVisible()
  await expect(rootLink).toHaveCount(0)
  await openTrash(page)
  await expect(row).toHaveCount(0)
})

test("保存失败时保留草稿，阻止删除请求", async ({ page }) => {
  const create = await directoryCreator(page)
  const id = await create("contents", { title: "不可丢失" })
  await page.goto(`/n/${id}`)
  const body = page.locator(".tiptap")
  await expect(body).toBeVisible()
  let deletes = 0
  await page.route(`**/api/v1/contents/${id}`, (route) => {
    if (route.request().method() === "PATCH")
      return route.fulfill({ status: 409, json: { code: "version_conflict" } })
    if (route.request().method() === "DELETE") deletes++
    return route.continue()
  })
  await body.fill("尚未保存的修改")
  await page.getByRole("button", { name: "不可丢失的更多操作" }).click()
  await page.getByRole("menuitem", { name: "删除", exact: true }).click()
  const dialog = page.getByRole("dialog")
  await dialog.getByRole("button", { name: "移入回收站" }).click()
  await expect(dialog.getByRole("alert")).toContainText("尚未保存")
  await dialog.getByRole("button", { name: "取消" }).click()
  expect(deletes).toBe(0)
  await expect(body).toHaveText("尚未保存的修改")
})

test("窄屏从全部记录删除无归属笔记并恢复", async ({ page }) => {
  const create = await directoryCreator(page)
  const title = "无归属的记录"
  await create("contents", { title })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto("/records")
  await page
    .getByRole("button", { name: `${title}的更多操作`, exact: true })
    .click()
  await page.getByRole("menuitem", { name: "删除", exact: true }).click()
  await page.getByRole("button", { name: "移入回收站" }).click()
  await expect(page.getByRole("link", { name: title })).toHaveCount(0)
  await page.getByRole("button", { name: "展开或收起目录" }).click()
  await openTrash(page)
  const row = page
    .getByRole("region", { name: "回收站" })
    .getByRole("listitem")
    .filter({ hasText: title })
  await row.getByRole("button", { name: "恢复" }).click()
  await expect(row).toHaveCount(0)
  await page.goto("/records")
  await expect(page.getByRole("link", { name: title })).toBeVisible()
})

test("窄屏长按目录时可取消删除，确认后侧栏仍能操作", async ({ page }) => {
  const create = await directoryCreator(page)
  await create("folders", { name: "空白资料库" })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto("/records")
  await page.getByRole("button", { name: "展开或收起目录" }).click()
  const label = page.getByText("空白资料库", { exact: true })
  for (const action of ["取消", "删除"]) {
    await label.dispatchEvent("pointerdown", {
      pointerType: "touch",
      button: 0,
      isPrimary: true,
      clientX: 92,
      clientY: 348,
    })
    const item = page.getByRole("menuitem", { name: "删除", exact: true })
    await expect(item).toBeVisible()
    await label.dispatchEvent("pointerup", { pointerType: "touch" })
    await item.click()
    const dialog = page.getByRole("dialog", { name: /删除「空白资料库」/ })
    await dialog.getByRole("button", { name: action, exact: true }).click()
    await expect(dialog).toHaveCount(0)
  }
  await expect(label).toHaveCount(0)
  await page.getByRole("link", { name: "全部记录", exact: true }).click()
  await page.getByRole("button", { name: "展开或收起目录" }).click()
  await expect(page.getByTestId("user-menu")).toBeVisible()
})

test("删除空白草稿的文件夹后，继续输入会保存到上级文件夹", async ({ page }) => {
  const create = await directoryCreator(page)
  const rootFolder = await create("folders", { name: "草稿位置" })
  const childFolder = await create("folders", {
    parent_id: rootFolder,
    name: "待移除文件夹",
  })
  await page.goto(`/?folder=${childFolder}&draft=${crypto.randomUUID()}`)
  await expect(page.getByRole("textbox", { name: "新笔记名称" })).toBeFocused()
  const sidebar = page.locator('[data-sidebar="sidebar"]')
  const dialog = await remove(
    page,
    sidebar.getByRole("link", { name: "待移除文件夹", exact: true }),
  )
  await dialog.getByRole("button", { name: "删除", exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page).toHaveURL(new RegExp(`folder=${rootFolder}`))
  const saved = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      response.url().endsWith("/api/v1/contents"),
  )
  await page.locator(".tiptap").fill("删除文件夹后继续写")
  await page.keyboard.press("ControlOrMeta+s")
  expect(await (await saved).json()).toMatchObject({
    folder_id: rootFolder,
  })
})

test("子笔记首次保存失败时，保留输入并阻止删除父笔记", async ({ page }) => {
  const create = await directoryCreator(page)
  const rootFolder = await create("folders", { name: "首次保存失败保护" })
  const parent = await create("contents", {
    title: "尚有草稿的父笔记",
    folder_id: rootFolder,
  })
  await page.goto(
    `/?folder=${rootFolder}&parent=${parent}&draft=${crypto.randomUUID()}`,
  )
  await page.route("**/api/v1/contents", (route) =>
    route.request().method() === "POST" ? route.abort() : route.continue(),
  )
  const body = page.locator(".tiptap")
  await body.fill("草稿需要保留")
  const dialog = await remove(
    page,
    page.getByRole("link", { name: "打开笔记「尚有草稿的父笔记」" }),
  )
  await dialog.getByRole("button", { name: "移入回收站" }).click()
  await expect(dialog.getByRole("alert")).toContainText("尚未保存")
  await dialog.getByRole("button", { name: "取消" }).click()
  await expect(body).toHaveText("草稿需要保留")
  await expect(
    page.getByRole("link", { name: "打开笔记「尚有草稿的父笔记」" }),
  ).toBeVisible()
})
