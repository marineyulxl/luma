import { expect, test } from "@playwright/test"

import { firstSuperuser, firstSuperuserPassword } from "./config"
import { logInUser } from "./utils/user"

const icon = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAFElEQVR4nGNsYGhgwAaYsIoOWgkAzQgBEJwaof4AAAAASUVORK5CYII=",
  "base64",
)

for (const mobile of [false, true]) {
  test(`${mobile ? "移动端" : "桌面端"}从侧栏编辑目录名称和图标`, async ({
    page,
  }) => {
    if (mobile) await page.setViewportSize({ width: 390, height: 844 })
    await logInUser(page, firstSuperuser, firstSuperuserPassword)

    const openSidebar = async () => {
      if (mobile)
        await page.getByRole("button", { name: "展开或收起目录" }).click()
    }
    await openSidebar()
    const space = `空间 ${crypto.randomUUID().slice(0, 8)}`
    const category = `分类 ${crypto.randomUUID().slice(0, 8)}`
    const updated = `${category} 已更新`
    const dialog = page
      .getByRole("dialog")
      .filter({
        has: page.getByRole("textbox", { name: "名称", exact: true }),
      })
      .last()

    await page.getByRole("button", { name: "新建空间" }).click()
    await dialog.getByRole("textbox", { name: "名称", exact: true }).fill(space)
    await dialog.getByRole("button", { name: "保存", exact: true }).click()
    await page.getByRole("button", { name: `${space}的更多操作` }).click()
    await page.getByRole("menuitem", { name: "新建分类" }).click()
    await dialog
      .getByRole("textbox", { name: "名称", exact: true })
      .fill(category)
    await dialog.getByRole("button", { name: "保存", exact: true }).click()
    await page.getByRole("button", { name: `${category}的更多操作` }).click()
    await page.getByRole("menuitem", { name: "编辑", exact: true }).click()
    await dialog
      .getByRole("textbox", { name: "名称", exact: true })
      .fill(updated)
    await dialog.getByLabel("上传图片").setInputFiles({
      name: "icon.png",
      mimeType: "image/png",
      buffer: icon,
    })
    await dialog.getByRole("button", { name: "保存", exact: true }).click()
    await expect(page.getByText(updated, { exact: true })).toBeVisible()
    const updatedMenu = page.getByRole("button", {
      name: `${updated}的更多操作`,
    })
    const image = updatedMenu.locator("..").locator("img")
    await expect(image).toHaveJSProperty("naturalWidth", 8)

    await page.reload()
    await openSidebar()
    await page.getByRole("button", { name: space, exact: true }).click()
    await expect(image).toHaveJSProperty("naturalWidth", 8)
  })
}
