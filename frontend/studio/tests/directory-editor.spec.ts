import { expect, test } from "@playwright/test"

import { firstSuperuser, firstSuperuserPassword } from "./config"
import { directoryCreator } from "./utils/notes"
import { logInUser } from "./utils/user"

const icon = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAFElEQVR4nGNsYGhgwAaYsIoOWgkAzQgBEJwaof4AAAAASUVORK5CYII=",
  "base64",
)

test("目录详情随主题切换，子文件夹和直属笔记分区展示", async ({
  page,
}, testInfo) => {
  const create = await directoryCreator(page)
  const rootFolder = await create("folders", { name: "设计手册" })
  const childFolder = await create("folders", {
    parent_id: rootFolder,
    name: "产品设计",
  })
  for (const name of ["交互模式", "设计系统", "用户研究"]) {
    await create("folders", { name, parent_id: childFolder })
  }
  for (const [title, text] of [
    [
      "界面中的留白",
      "用间距表达信息的亲疏关系，让读者一眼看出哪些内容属于同一组。",
    ],
    [
      "深色主题的配色",
      "先确定阅读区的底色，再逐层调整文字、分隔线和控件的对比度。",
    ],
    ["导航与信息层级", "从常用路径入手，减少在不同页面间反复切换的次数。"],
  ]) {
    await create("contents", {
      folder_id: childFolder,
      title,
      body: {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text }] }],
      },
    })
  }
  await page.goto("/records")
  const sidebar = page.locator('[data-sidebar="sidebar"]')
  await sidebar.getByRole("button", { name: "设计手册", exact: true }).click()
  await sidebar.getByRole("link", { name: "产品设计", exact: true }).click()
  await page.mouse.move(0, 0)
  const main = page.getByRole("main")
  const folders = main.getByRole("region", { name: "子文件夹" })
  const notes = main.getByRole("region", { name: "记录列表" })
  await expect(folders.getByRole("link")).toHaveCount(3)
  await expect(notes.getByRole("link")).toHaveCount(3)
  await expect(notes).toContainText("阅读区的底色")
  const compose = main.getByRole("link", { name: "新建笔记", exact: true })
  const capture = async (name: string) => {
    if (process.env.LUMA_VISUAL_CHECK)
      await page.screenshot({
        path: testInfo.outputPath(`${name}.png`),
        animations: "disabled",
      })
  }
  await expect(compose).toHaveCSS("background-color", "rgb(15, 23, 42)")
  await capture("folders-light")
  await page.getByTestId("theme-button").click()
  await page.getByTestId("dark-mode").click()
  await expect(compose).toHaveCSS("background-color", "rgb(226, 232, 240)")
  await expect(compose).toHaveCSS("color", "rgb(15, 23, 42)")
  await capture("folders-dark")
  await page.getByRole("button", { name: "EN", exact: true }).click()
  const english = main.getByRole("link", { name: "New note", exact: true })
  await expect(english).toHaveCSS("color", "rgb(15, 23, 42)")
  await page.getByRole("button", { name: "中文", exact: true }).click()
  await page.mouse.move(0, 0)
  await page.setViewportSize({ width: 360, height: 800 })
  await expect(compose).toBeInViewport({ ratio: 1 })
  await capture("folders-mobile")
  await folders.getByRole("link", { name: "用户研究" }).click()
  await expect(folders).toHaveCount(0)
  await expect(notes.getByRole("status")).toContainText("「用户研究」")
  await expect(notes.getByRole("link")).toHaveCount(0)
  await capture("folders-empty")
})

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
    const rootFolder = `顶层文件夹 ${crypto.randomUUID().slice(0, 8)}`
    const childFolder = `子文件夹 ${crypto.randomUUID().slice(0, 8)}`
    const updated = `${childFolder} 已更新`
    const createMenu = (name: string) =>
      page.getByRole("button", { name: `在「${name}」下新建`, exact: true })
    const childForm = page.getByRole("form", { name: "新建文件夹" })
    const childName = childForm.getByRole("textbox", { name: "名称" })

    await page.getByRole("button", { name: "新建文件夹" }).click()
    const inline = page.getByRole("form", { name: "新建文件夹" })
    const field = inline.getByRole("textbox", { name: "名称", exact: true })
    await expect(field).toBeFocused()
    await expect(page.getByRole("dialog", { name: "新建文件夹" })).toHaveCount(
      0,
    )
    await field.fill("取消创建")
    await field.press("Escape")
    await expect(inline).toHaveCount(0)
    await page.getByRole("button", { name: "新建文件夹" }).click()
    await field.fill(rootFolder)
    if (process.env.LUMA_VISUAL_CHECK)
      await page.screenshot({
        path: testInfo.outputPath(mobile ? "inline-mobile.png" : "inline.png"),
      })
    await field.press("Enter")
    await expect(inline).toHaveCount(0)
    const picker = page.getByRole("dialog", { name: "选择图标", exact: true })
    const rootMenu = createMenu(rootFolder)
    if (!mobile) {
      await page.getByRole("button", { name: "新建文件夹" }).hover()
      await expect(rootMenu).toHaveCSS("opacity", "0")
      await page.getByRole("link", { name: rootFolder, exact: true }).hover()
      await expect(rootMenu).toHaveCSS("opacity", "1")
    } else {
      await expect(rootMenu).toHaveCSS("opacity", "1")
    }
    await rootMenu.click()
    await expect(page.getByRole("menuitem")).toHaveText([
      "新建笔记",
      "新建文件夹",
    ])
    if (process.env.LUMA_VISUAL_CHECK)
      await page.screenshot({
        animations: "disabled",
        path: testInfo.outputPath("menu.png"),
      })
    await page.getByRole("menuitem", { name: "新建文件夹" }).click()
    await expect(page.getByRole("dialog", { name: "新建文件夹" })).toHaveCount(
      0,
    )
    await expect(childName).toBeFocused()
    await expect(childName).toHaveValue("新建文件夹")
    await expect(childForm.getByRole("button")).toHaveCount(0)
    expect(
      await childName.evaluate(
        (input: HTMLInputElement) =>
          input.selectionEnd === input.value.length &&
          input.selectionStart === 0,
      ),
    ).toBe(true)
    await childName.fill("取消创建")
    await childName.press("Escape")
    await expect(childForm).toHaveCount(0)
    await expect(rootMenu).toBeFocused()
    await rootMenu.click()
    await page.getByRole("menuitem", { name: "新建文件夹" }).click()
    await expect(childName).toHaveValue("新建文件夹")
    await childName.fill(childFolder)
    if (process.env.LUMA_VISUAL_CHECK)
      await page.screenshot({ path: testInfo.outputPath("childFolder.png") })
    if (mobile) await childName.blur()
    else await childName.press("Enter")
    await expect(childForm).toHaveCount(0)
    const childLink = page.getByText(childFolder, { exact: true })
    if (mobile) {
      await childLink.dispatchEvent("pointerdown", {
        pointerType: "touch",
        button: 0,
        isPrimary: true,
      })
    } else {
      await childLink.click({ button: "right" })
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
      await childLink.dispatchEvent("pointerup", { pointerType: "touch" })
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
      breadcrumbs.getByRole("link", { name: rootFolder, exact: true }),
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
    await expect(breadcrumbs).toContainText("/📚")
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
    await expect(breadcrumbs.locator("img")).toHaveJSProperty("naturalWidth", 8)
    await openSidebar()
    const updatedMenu = createMenu(updated)
    const image = updatedMenu.locator("..").locator("img")
    await expect(image).toHaveJSProperty("naturalWidth", 8)

    await page.reload()
    await openSidebar()
    await expect(
      page.getByRole("button", { name: rootFolder, exact: true }),
    ).toHaveAttribute("aria-expanded", "true")
    await expect(image).toHaveJSProperty("naturalWidth", 8)

    await rootMenu.click()
    await page.getByRole("menuitem", { name: "新建笔记" }).click()
    const breadcrumb = page.getByRole("navigation", { name: "目录路径" })
    await expect(
      breadcrumb.getByRole("link", { name: rootFolder, exact: true }),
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
    await page.getByRole("link", { name: rootFolder, exact: true }).click()
    await expect(
      main.getByRole("heading", { name: rootFolder, exact: true }),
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
