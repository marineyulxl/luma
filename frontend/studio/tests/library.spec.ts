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
