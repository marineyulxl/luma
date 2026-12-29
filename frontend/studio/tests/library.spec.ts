import { mkdir, readFile, writeFile } from "node:fs/promises"
import { expect, test } from "@playwright/test"
import { directoryCreator, loginForNoteTest } from "./utils/notes"

test("中文正文命中片段、路径、高亮与方向键打开", async ({ page }) => {
  const create = await directoryCreator(page)
  const folder_id = await create("folders", { name: "资料汇总" })
  const childId = await create("folders", {
    parent_id: folder_id,
    name: "长期记忆",
  })
  const id = await create("contents", {
    title: "纸飞机",
    folder_id: childId,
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
  await page.goto(`/n/${id}`)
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
  await page.goto(`/n/${id}`)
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

test("批量导入 Markdown 目录并导出单篇", async ({ page }, info) => {
  await loginForNoteTest(page)
  const dir = info.outputPath("我的文稿")
  await mkdir(`${dir}/研究/草稿`, { recursive: true })
  await writeFile(
    `${dir}/研究/草稿/笔记.md`,
    "# 导入的标题\n\n这是一段**加粗**正文\n\n- 示例列表\n",
  )
  await writeFile(`${dir}/研究/第二篇.markdown`, "第二篇内容")
  await writeFile(`${dir}/其他.txt`, "ignore")
  await page.goto("/records")
  await page.getByTestId("user-menu").click()
  await page.getByRole("menuitem", { name: "导入 Markdown" }).click()
  const dialog = page.getByRole("dialog")
  await dialog.locator("input[webkitdirectory]").setInputFiles(dir)
  await dialog.getByRole("button", { name: "导入 2 篇" }).click()
  await expect(dialog.getByText("已导入", { exact: true })).toHaveCount(2)
  await dialog.getByRole("button", { name: "完成" }).click()
  const link = page
    .locator(".notes-pane")
    .getByRole("link", { name: "导入的标题", exact: true })
  await expect(link).toContainText("我的文稿 / 研究 / 草稿")
  await link.click()
  await expect(page.locator(".tiptap strong")).toHaveText("加粗")
  await page
    .locator(".studio-header")
    .getByRole("button", { name: "导入的标题的更多操作" })
    .click()
  const download = page.waitForEvent("download")
  await page.getByRole("menuitem", { name: "导出 Markdown" }).click()
  const file = await download
  expect(file.suggestedFilename()).toBe("导入的标题.md")
  const result = await readFile(await file.path(), "utf8")
  expect(result).toContain("**加粗**")
  expect(result).toContain("示例列表")
})

test("窄屏 Markdown 部分失败后只重试失败项", async ({ page }) => {
  await loginForNoteTest(page)
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto("/records")
  await page.getByRole("button", { name: "展开或收起目录" }).click()
  await page.getByTestId("user-menu").click()
  await page.getByRole("menuitem", { name: "导入 Markdown" }).click()
  const dialog = page.getByRole("dialog", { name: "导入 Markdown" })
  const attempts: string[] = []
  await page.route("**/api/v1/imports/markdown", async (route) => {
    const file = route.request().postDataJSON().path
    attempts.push(file)
    if (attempts.length === 2) await route.abort("failed")
    else await route.continue()
  })
  await dialog
    .locator('input[accept=".md,.markdown,.html,.htm"]')
    .setInputFiles(
      ["英语.md", "历史.md"].map((name) => ({
        name,
        mimeType: "text/markdown",
        buffer: Buffer.from("## 一段文字\n\n- [ ] 未完成"),
      })),
    )
  await dialog.getByRole("button", { name: "导入 2 篇" }).click()
  await dialog.getByRole("button", { name: "重试失败项" }).click()
  await expect(dialog.getByText("已导入", { exact: true })).toHaveCount(2)
  expect(attempts).toEqual(["英语.md", "历史.md", "历史.md"])
  expect(
    await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true)
})

test("HTML 导入保留安全原文，编辑稿独立保存", async ({ page }) => {
  await loginForNoteTest(page)
  await page.setViewportSize({ width: 1360, height: 1000 })
  const requests: string[] = []
  await page.route("https://snapshot.invalid/**", (r) => {
    requests.push(r.request().url())
    return r.abort()
  })
  await page.goto("/records")
  await page.getByTestId("user-menu").click()
  await page.getByRole("menuitem", { name: /导入 Markdown/ }).click()
  const dialog = page.getByRole("dialog")
  const source = await readFile("tests/fixtures/html-study.html", "utf8")
  const unsafe =
    '<script>document.title="script executed"</script><img src="https://snapshot.invalid/img"><iframe src="https://snapshot.invalid/frame"></iframe><p onclick="alert(1)" style="background-image:url(https://snapshot.invalid/bg)"></p>'
  await dialog.locator("input[accept]").setInputFiles({
    name: "study.html",
    mimeType: "text/html",
    buffer: Buffer.from(source + unsafe),
  })
  await dialog.getByRole("button", { name: "导入 1 篇" }).click()
  await expect(dialog.getByText("已导入", { exact: true })).toBeVisible({
    timeout: 15000,
  })
  await dialog.getByRole("button", { name: "完成" }).click()
  await page
    .locator(".notes-pane")
    .getByRole("link", { name: "四小时学习计划", exact: true })
    .click()
  const editor = page.locator(".tiptap").first()
  await expect(editor.locator("h1")).toHaveText("四小时学习计划", {
    timeout: 15000,
  })
  await expect(editor.locator("table")).toHaveCount(2)
  const chart = editor.locator("table").first()
  await expect(chart.locator("th").nth(1)).toHaveText("独立编程实践")
  await expect(chart.locator("td").nth(1)).toHaveText("120 分")
  await editor.screenshot({
    path: test.info().outputPath("html-editor.png"),
    animations: "disabled",
  })
  await editor.locator("h1").click()
  await page.keyboard.press("End")
  const saved = page.waitForResponse(
    (r) =>
      r.url().includes("/contents/") &&
      ["PUT", "PATCH"].includes(r.request().method()),
  )
  await page.keyboard.insertText("·我的修改")
  expect((await saved).ok()).toBeTruthy()
  await page.reload()
  await expect(editor.locator("h1")).toContainText("我的修改")
  await page.getByRole("button", { name: "查看原文" }).click()
  const html = page.getByTestId("html-snapshot")
  await expect(html.locator("h1")).toHaveText("四小时学习计划")
  await expect(html.getByText("120 分", { exact: true })).toHaveCSS(
    "background-color",
    "rgb(57, 132, 118)",
  )
  await expect(html.locator("iframe,img,script,[onclick]")).toHaveCount(0)
  expect(requests).toEqual([])
  await dialog.screenshot({
    path: test.info().outputPath("html-preview.png"),
    animations: "disabled",
  })
  await page.getByRole("button", { name: "返回编辑" }).click()
  await expect(editor.locator("h1")).toContainText("我的修改")
})
