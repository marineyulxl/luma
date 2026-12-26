import { expect, type Page, test } from "@playwright/test"
import { directoryCreator } from "./utils/notes"

function keyboardTree(page: Page) {
  const sidebar = page.locator('[data-sidebar="sidebar"]')
  const row = (name: string) => sidebar.getByRole("link", { name, exact: true })
  const toggle = (name: string) =>
    sidebar.getByRole("button", { name, exact: true })
  const field = sidebar
    .getByRole("form", { name: "重命名" })
    .getByRole("textbox")
  async function step(key: string, name: string) {
    await page.keyboard.press(key)
    await expect(row(name)).toBeFocused()
  }
  return { row, toggle, field, step }
}

test("方向键按可见层级浏览空间、分类和子笔记，Enter 才打开", async ({
  page,
}) => {
  const create = await directoryCreator(page)
  const space_id = await create("spaces", { name: "键盘目录" })
  await create("spaces", { name: "下个空间" })
  const category_id = await create(`spaces/${space_id}/categories`, {
    name: "素材库",
  })
  const parent_note_id = await create("contents", {
    space_id,
    category_id,
    title: "采集",
  })
  const child = await create("contents", {
    space_id,
    category_id,
    parent_note_id,
    title: "摘录",
  })
  await create("contents", { space_id, title: "根级笔记" })
  await page.goto("/records")
  const { row, toggle, field, step } = keyboardTree(page)
  const parent = "打开笔记「采集」"
  const leaf = "打开笔记「摘录」"
  await row("键盘目录").focus()
  await step("ArrowDown", "下个空间")
  await step("ArrowDown", "下个空间")
  await step("ArrowUp", "键盘目录")
  await step("ArrowRight", "键盘目录")
  await expect(row("素材库")).toBeVisible()
  await step("ArrowRight", "素材库")
  await step("ArrowRight", "素材库")
  await step("ArrowDown", parent)
  await step("ArrowRight", parent)
  await step("ArrowRight", leaf)
  await step("ArrowRight", leaf)
  await page.keyboard.press("F2")
  await expect(field).toBeFocused()
  await expect(field).toHaveValue("摘录")
  await step("Escape", leaf)
  await step("ArrowDown", "打开笔记「根级笔记」")
  await step("ArrowUp", leaf)
  await step("ArrowLeft", parent)
  await step("ArrowLeft", parent)
  await expect(row(leaf)).toHaveCount(0)
  await step("ArrowLeft", "素材库")
  await step("ArrowLeft", "素材库")
  await expect(toggle("素材库")).toHaveAttribute("aria-expanded", "false")
  await step("ArrowLeft", "键盘目录")
  await step("ArrowLeft", "键盘目录")
  await expect(row("素材库")).toHaveCount(0)
  await step("ArrowLeft", "键盘目录")
  await expect(page).toHaveURL(/\/records$/)
  await toggle("键盘目录").press("ArrowRight")
  await expect(row("素材库")).toBeVisible()
  await step("ArrowDown", "素材库")
  await step("ArrowRight", "素材库")
  await step("ArrowDown", parent)
  await step("ArrowRight", parent)
  await step("ArrowDown", leaf)
  await page.keyboard.press("Enter")
  await expect(page).toHaveURL(new RegExp(child))
  await expect(
    page.getByRole("textbox", { name: "标题", exact: true }),
  ).toHaveText("摘录")
})

test("F2 原位改名，取消或确认后回到原行，输入区保留原生按键", async ({
  page,
}) => {
  const create = await directoryCreator(page)
  const space_id = await create("spaces", { name: "写作项目" })
  const category_id = await create(`spaces/${space_id}/categories`, {
    name: "章节",
  })
  const note = await create("contents", {
    space_id,
    category_id,
    title: "开头",
  })
  await page.goto(`/?note=${note}`)
  const { row, field, step } = keyboardTree(page)
  const body = page.locator(".tiptap")
  await body.fill("保留正文")
  await body.press("F2")
  await body.press("ArrowLeft")
  await expect(body).toBeFocused()
  await expect(field).toHaveCount(0)
  await row("写作项目").press("Shift+F2")
  await expect(field).toHaveCount(0)
  await row("写作项目").press("F2")
  await expect(field).toBeFocused()
  await expect(field).toHaveValue("写作项目")
  await field.fill("放弃")
  await field.press("ArrowLeft")
  await expect(field).toBeFocused()
  await step("Escape", "写作项目")
  await step("ArrowDown", "章节")
  await page.keyboard.press("F2")
  await expect(field).toBeFocused()
  await page.keyboard.insertText("第一章")
  await step("Enter", "第一章")
  await step("ArrowDown", "打开笔记「开头」")
  await page.keyboard.press("F2")
  await expect(field).toBeFocused()
  await field.fill("序言")
  await step("Enter", "打开笔记「序言」")
  await expect(
    page.getByRole("textbox", { name: "标题", exact: true }),
  ).toHaveText("序言")
  await expect(body).toHaveText("保留正文")
  await step("ArrowLeft", "第一章")
  await page.keyboard.press("F2")
  await expect(field).toBeFocused()
  await field.fill("前言")
  await body.click()
  await expect(row("前言")).toBeVisible()
  await expect(body).toBeFocused()
  await expect(page).toHaveURL(new RegExp(note))
})
