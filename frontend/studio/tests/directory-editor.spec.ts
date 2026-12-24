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
  }, testInfo) => {
    await page.setViewportSize(
      mobile ? { width: 390, height: 844 } : { width: 1280, height: 1000 },
    )
    await logInUser(page, firstSuperuser, firstSuperuserPassword)

    const openSidebar = async () => {
      if (mobile)
        await page.getByRole("button", { name: "展开或收起目录" }).click()
    }
    await openSidebar()
    const space = `空间 ${crypto.randomUUID().slice(0, 8)}`
    const category = `分类 ${crypto.randomUUID().slice(0, 8)}`
    const updated = `${category} 已更新`
    const createMenu = (name: string) =>
      page.getByRole("button", { name: `在「${name}」下新建`, exact: true })
    const categoryForm = page.getByRole("form", { name: "新建分类" })
    const categoryName = categoryForm.getByRole("textbox", { name: "名称" })

    await page.getByRole("button", { name: "新建空间" }).click()
    const inline = page.getByRole("form", { name: "新建空间" })
    const field = inline.getByRole("textbox", { name: "名称", exact: true })
    await expect(field).toBeFocused()
    await expect(page.getByRole("dialog", { name: "新建空间" })).toHaveCount(0)
    await field.fill("取消创建")
    await field.press("Escape")
    await expect(inline).toHaveCount(0)
    await page.getByRole("button", { name: "新建空间" }).click()
    await field.fill(space)
    if (process.env.LUMA_VISUAL_CHECK)
      await page.screenshot({
        path: testInfo.outputPath(mobile ? "inline-mobile.png" : "inline.png"),
      })
    await field.press("Enter")
    await expect(inline).toHaveCount(0)
    const picker = page.getByRole("dialog", { name: "选择图标", exact: true })
    const spaceMenu = createMenu(space)
    if (!mobile) {
      await page.getByRole("button", { name: "新建空间" }).hover()
      await expect(spaceMenu).toHaveCSS("opacity", "0")
      await page.getByRole("button", { name: space, exact: true }).hover()
      await expect(spaceMenu).toHaveCSS("opacity", "1")
    } else {
      await expect(spaceMenu).toHaveCSS("opacity", "1")
    }
    await spaceMenu.click()
    await expect(page.getByRole("menuitem")).toHaveText([
      "新建笔记",
      "新建分类",
    ])
    if (process.env.LUMA_VISUAL_CHECK)
      await page.screenshot({
        animations: "disabled",
        path: testInfo.outputPath("menu.png"),
      })
    await page.getByRole("menuitem", { name: "新建分类" }).click()
    await expect(page.getByRole("dialog", { name: "新建分类" })).toHaveCount(0)
    await expect(categoryName).toBeFocused()
    await expect(categoryName).toHaveValue("新建分类")
    await expect(categoryForm.getByRole("button")).toHaveCount(0)
    expect(
      await categoryName.evaluate(
        (input: HTMLInputElement) =>
          input.selectionEnd === input.value.length &&
          input.selectionStart === 0,
      ),
    ).toBe(true)
    await categoryName.fill("取消创建")
    await categoryName.press("Escape")
    await expect(categoryForm).toHaveCount(0)
    await expect(spaceMenu).toBeFocused()
    await spaceMenu.click()
    await page.getByRole("menuitem", { name: "新建分类" }).click()
    await expect(categoryName).toHaveValue("新建分类")
    await categoryName.fill(category)
    if (process.env.LUMA_VISUAL_CHECK)
      await page.screenshot({ path: testInfo.outputPath("category.png") })
    if (mobile) await categoryName.blur()
    else await categoryName.press("Enter")
    await expect(categoryForm).toHaveCount(0)
    const categoryLink = page.getByText(category, { exact: true })
    if (mobile) {
      await categoryLink.dispatchEvent("pointerdown", {
        pointerType: "touch",
        button: 0,
        isPrimary: true,
      })
    } else {
      await categoryLink.click({ button: "right" })
    }
    await expect(page.getByRole("menuitem")).toHaveText([
      "重命名",
      "移动到",
      "删除",
    ])
    if (process.env.LUMA_VISUAL_CHECK && !mobile)
      await page.screenshot({
        path: testInfo.outputPath("actions.png"),
        animations: "disabled",
      })
    if (mobile)
      await categoryLink.dispatchEvent("pointerup", { pointerType: "touch" })
    await page.getByRole("menuitem", { name: "重命名", exact: true }).click()
    const main = page.getByRole("main")
    const name = page.getByRole("form", { name: "重命名" }).getByRole("textbox")
    await expect(name).toBeFocused()
    await name.fill(updated)
    await name.press("Enter")
    await expect(name).toHaveCount(0)
    await page.getByRole("link", { name: updated, exact: true }).click()
    await expect(
      main.getByRole("heading", { name: updated, exact: true }),
    ).toBeVisible()
    const breadcrumbs = page.getByRole("navigation", { name: "目录路径" })
    await expect(
      breadcrumbs.getByRole("link", { name: space, exact: true }),
    ).toBeVisible()
    await expect(
      breadcrumbs.getByRole("link", { name: updated, exact: true }),
    ).toHaveAttribute("aria-current", "page")
    const iconTrigger = main.getByRole("button", { name: "选择图标" })
    await iconTrigger.click()
    await expect(picker).toBeInViewport({ ratio: 1 })
    await picker.getByRole("searchbox").fill("books")
    await picker.getByTitle("Books", { exact: true }).click()
    await expect(iconTrigger).toContainText("📚")
    await iconTrigger.click()
    await picker.getByRole("tab", { name: "上传", exact: true }).click()
    await picker.getByLabel("上传图片").setInputFiles({
      name: "icon.png",
      mimeType: "image/png",
      buffer: icon,
    })
    await expect(picker).toHaveCount(0)
    await expect(
      main.getByRole("button", { name: "选择图标" }).locator("img"),
    ).toHaveJSProperty("naturalWidth", 8)
    await openSidebar()
    if (mobile)
      await page.getByRole("button", { name: space, exact: true }).click()
    const updatedMenu = createMenu(updated)
    const image = updatedMenu.locator("..").locator("img")
    await expect(image).toHaveJSProperty("naturalWidth", 8)

    await page.reload()
    await openSidebar()
    await page.getByRole("button", { name: space, exact: true }).click()
    await expect(image).toHaveJSProperty("naturalWidth", 8)

    await spaceMenu.click()
    await page.getByRole("menuitem", { name: "新建笔记" }).click()
    const breadcrumb = page.getByRole("navigation", { name: "目录路径" })
    await expect(
      breadcrumb.getByRole("link", { name: space, exact: true }),
    ).toBeVisible()
    await openSidebar()
    const nameInput = page.getByRole("textbox", { name: "新笔记名称" })
    await expect(nameInput).toBeVisible()
    if (!mobile) await expect(nameInput).toBeFocused()
    await updatedMenu.click()
    await page.getByRole("menuitem", { name: "新建笔记" }).click()
    await expect(
      breadcrumb.getByRole("link", { name: updated, exact: true }),
    ).toBeVisible()
    await openSidebar()
    await expect(nameInput).toBeVisible()
    if (!mobile) await expect(nameInput).toBeFocused()
    await page.getByRole("link", { name: "新建笔记", exact: true }).click()
    await expect(breadcrumb.getByRole("link")).toHaveCount(0)
    await openSidebar()
    await expect(nameInput).toHaveCount(0)
    await page.getByRole("link", { name: space, exact: true }).click()
    await expect(
      main.getByRole("heading", { name: space, exact: true }),
    ).toBeVisible()
    await main.getByRole("link", { name: updated, exact: true }).click()
    await expect(
      main.getByRole("heading", { name: updated, exact: true }),
    ).toBeVisible()
    if (!mobile)
      await page.getByRole("button", { name: "收起侧栏", exact: true }).click()
    await main.getByRole("link", { name: "新建笔记", exact: true }).click()
    await expect(
      breadcrumb.getByRole("link", { name: updated, exact: true }),
    ).toBeVisible()
    await openSidebar()
    await expect(nameInput).toBeVisible()
    if (!mobile) await expect(nameInput).toBeFocused()
    await nameInput.fill("目录内改名")
    await nameInput.press("Enter")
    await expect(page.locator(".tiptap")).toBeFocused()
    await expect(
      page.getByRole("textbox", { name: "标题", exact: true }),
    ).toHaveText("目录内改名")
  })
}
