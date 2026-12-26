import { expect, test } from "@playwright/test"
import { directoryCreator } from "./utils/notes"

test("中文正文命中片段、路径、高亮与方向键打开", async ({ page }) => {
  const create = await directoryCreator(page)
  const space_id = await create("spaces", { name: "资料汇总" })
  const category_id = await create(`spaces/${space_id}/categories`, {
    name: "长期记忆",
  })
  const id = await create("contents", {
    title: "纸飞机",
    space_id,
    category_id,
    body: {
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: `${"远".repeat(180)}记忆` },
            { type: "text", text: "AI碎片", marks: [{ type: "bold" }] },
          ],
        },
      ],
    },
  })
  await page.goto("/records")
  await expect(page.getByTestId("user-menu")).toBeVisible()
  await page.keyboard.press("ControlOrMeta+k")
  const dialog = page.getByRole("dialog")
  const input = dialog.getByRole("searchbox")
  await input.fill("记忆ai")
  const row = dialog.getByRole("link", { name: "纸飞机" })
  await expect(row.locator("mark")).toHaveText("记忆AI")
  await expect(row.locator(".note-location")).toContainText(
    "资料汇总 / 长期记忆",
  )
  await input.press("ArrowDown")
  await expect(row).toBeFocused()
  await page.keyboard.press("ArrowUp")
  await expect(input).toBeFocused()
  await input.press("Enter")
  await expect(page).toHaveURL(new RegExp(id))
})

test("标签新建、改色、筛选和解除", async ({ page }) => {
  const create = await directoryCreator(page)
  await create("contents", { title: "隐藏记录" })
  const id = await create("contents", { title: "标签测试" })
  await page.goto(`/?note=${id}`)
  await page.getByRole("button", { name: "添加标签" }).click()
  const dialog = page.getByRole("dialog")
  await dialog.getByLabel("标签名称").fill("研究")
  await dialog.getByRole("button", { name: "新建并添加" }).click()
  await dialog.getByRole("button", { name: "编辑标签 研究" }).click()
  await dialog.getByRole("button", { name: "#9333ea" }).click()
  await dialog.getByRole("button", { name: "保存", exact: true }).click()
  await expect(
    dialog
      .getByRole("button", { name: "研究", exact: true })
      .locator("span")
      .first(),
  ).toHaveCSS("background-color", "rgb(147, 51, 234)")
  await page.keyboard.press("Escape")
  await expect(dialog).toHaveCount(0)
  await page.keyboard.press("ControlOrMeta+k")
  await dialog.getByRole("button", { name: "按标签筛选" }).click()
  await page.getByRole("menuitem", { name: "研究" }).click()
  await expect(dialog.getByRole("link", { name: "标签测试" })).toBeVisible()
  await expect(dialog.getByRole("link", { name: "隐藏记录" })).toHaveCount(0)
  await page.keyboard.press("Escape")
  await page.getByRole("button", { name: "添加标签" }).click()
  const assigned = dialog.getByRole("button", { name: "研究", exact: true })
  await assigned.click()
  await expect(assigned).toHaveAttribute("aria-pressed", "false")
})

test("历史预览和恢复保留恢复前正文，刷新可重开", async ({ page }) => {
  const create = await directoryCreator(page)
  const id = await create("contents", {
    title: "时间线",
    body: {
      content: [
        { type: "paragraph", content: [{ type: "text", text: "原始正文" }] },
      ],
    },
  })
  await page.goto(`/?note=${id}`)
  const body = page.getByRole("textbox", { name: "正文" })
  await expect(body).toHaveText("原始正文")
  await body.fill("改写后的正文")
  const open = async () => {
    await page.getByRole("button", { name: "时间线的更多操作" }).click()
    await page.getByRole("menuitem", { name: "历史版本" }).click()
  }
  await open()
  const dialog = page.getByRole("dialog")
  await expect(dialog.getByRole("article")).toContainText("原始正文")
  await dialog.getByRole("button", { name: "恢复此版本" }).click()
  await dialog.getByRole("button", { name: "确认恢复" }).click()
  await expect(dialog).toBeHidden()
  await expect(body).toHaveText("原始正文")
  await page.reload()
  await expect(body).toHaveText("原始正文")
  await open()
  await dialog.getByRole("button", { name: /^版本 2 / }).click()
  await expect(dialog.getByRole("article")).toContainText("改写后的正文")
})
