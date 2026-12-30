import { readFile } from "node:fs/promises"
import type { Locator, Page } from "@playwright/test"
import { expect, test } from "./fixtures"
import { loginForNoteTest } from "./utils/notes"

test.use({ authenticated: false })
const api = process.env.VITE_API_URL

async function png(page: Page, width: number, name: string) {
  const data = await page.evaluate((pixels) => {
    const canvas = document.createElement("canvas")
    canvas.width = pixels
    canvas.height = pixels / 2
    canvas.getContext("2d")!.fillRect(0, 0, pixels, pixels / 2)
    return canvas.toDataURL().split(",")[1]
  }, width)
  return { name, mimeType: "image/png", buffer: Buffer.from(data, "base64") }
}

async function choose(page: Page, image: Locator, name: string) {
  await image.click({ button: "right" })
  await page
    .getByRole("menu", { name: "图片操作" })
    .getByText(name, { exact: true })
    .click()
}

function saved(page: Page, id: string) {
  return page.waitForResponse(
    (res) =>
      res.url() === `${api}/api/v1/contents/${id}` &&
      res.request().method() === "PATCH" &&
      res.ok(),
  )
}

async function oldNote(page: Page) {
  const headers = await loginForNoteTest(page)
  const uploaded = await page.request.post(`${api}/api/v1/attachments`, {
    headers,
    multipart: {
      request_id: crypto.randomUUID(),
      file: await png(page, 240, "old.png"),
    },
  })
  const attachment = (await uploaded.json()).id
  const created = await page.request.post(`${api}/api/v1/contents`, {
    headers,
    data: {
      request_id: crypto.randomUUID(),
      title: "图片验收",
      body: {
        content: [
          { type: "paragraph", content: [{ type: "text", text: "开头" }] },
          {
            type: "image",
            attrs: { attachment_id: attachment, alt: "旧图片", width: 120 },
          },
          { type: "paragraph", content: [{ type: "text", text: "结尾" }] },
        ],
      },
    },
  })
  const { id } = await created.json()
  await page.goto(`/n/${id}`)
  const body = page.locator(".tiptap")
  const image = body.getByRole("img", { name: "旧图片" })
  await expect(image).toHaveCSS("width", "120px")
  return { id, body, image, attachment }
}

test("旧图片右键对齐、转行内，重开后与文字同行，切回块级可撤销", async ({
  page,
}) => {
  const { id, body, image, attachment } = await oldNote(page)
  await choose(page, image, "居中对齐")
  await expect(body.locator(".node-image [data-node-view-wrapper]")).toHaveCSS(
    "justify-content",
    "center",
  )
  const changed = page.waitForResponse(
    (res) =>
      res.url() === `${api}/api/v1/contents/${id}` &&
      res.request().method() === "PATCH" &&
      res.request().postData()?.includes("inlineImage") === true &&
      res.ok(),
  )
  await choose(page, image, "转为行内图片")
  await expect(body.locator("p").first().getByRole("img")).toHaveCSS(
    "width",
    "120px",
  )
  expect((await (await changed).json()).attachment_ids).toEqual([attachment])
  await page.reload()
  await expect(body.locator("p").first().getByRole("img")).toHaveCSS(
    "width",
    "120px",
  )
  await body.locator("p").first().click()
  await page.keyboard.press("End")
  await page.keyboard.insertText("图后")
  await expect(body.locator("p").first()).toHaveText("开头图后")
  await choose(page, image, "独占一行")
  await expect(body.locator(".node-image [data-node-view-wrapper]")).toHaveCSS(
    "justify-content",
    "center",
  )
  await expect(body.locator("p")).toHaveText(["开头", "图后", "结尾"])
  await page.keyboard.press("ControlOrMeta+z")
  await expect(body.locator("p").first().getByRole("img")).toBeVisible()
  await expect(body.locator("p")).toHaveText(["开头图后", "结尾"])
  await page
    .locator(".studio-header")
    .getByRole("button", { name: "图片验收的更多操作" })
    .click()
  const download = page.waitForEvent("download")
  await page.getByRole("menuitem", { name: "导出 Markdown" }).click()
  const markdown = await readFile(await (await download).path(), "utf8")
  expect(markdown).toMatch(/开头.*旧图片.*图后/)
  expect(markdown).not.toContain(attachment)
})

test("多张图片并排插入和重开，窄屏不溢出，历史图片只读", async ({ page }) => {
  await loginForNoteTest(page)
  await page.goto(`/?draft=${crypto.randomUUID()}`)
  const body = page.locator(".tiptap")
  await expect(body).toBeEditable()
  const created = page.waitForResponse(
    (res) => res.url() === `${api}/api/v1/contents` && res.status() === 201,
  )
  await page
    .locator('input[type=file][multiple][accept*="image/png"]')
    .setInputFiles([
      await png(page, 800, "a.png"),
      await png(page, 800, "b.png"),
    ])
  const { id, attachment_ids } = await (await created).json()
  expect(attachment_ids).toHaveLength(2)
  await page.goto(`/n/${id}`)
  const images = body.locator(".node-inlineImage img")
  await expect(images).toHaveCount(2)
  for (const width of [1280, 360]) {
    await page.setViewportSize({ width, height: 760 })
    await expect
      .poll(async () =>
        images.evaluateAll((nodes) => {
          const [a, b] = nodes.map((n) => n.getBoundingClientRect())
          return (
            a.width > 50 &&
            Math.abs(a.y - b.y) < 1 &&
            a.right <= b.left &&
            b.right <= innerWidth
          )
        }),
      )
      .toBe(true)
  }
  await page.setViewportSize({ width: 1280, height: 760 })
  await choose(page, images.first(), "独占一行")
  await choose(page, body.locator(".node-image img"), "转为行内图片")
  await expect(
    body.locator("p").first().locator(".node-inlineImage img"),
  ).toHaveCount(2)
  const update = saved(page, id)
  await choose(page, images.first(), "删除图片")
  expect((await (await update).json()).attachment_ids).toHaveLength(1)
  await expect(images).toHaveCount(1)
  await page.getByRole("textbox", { name: "标题" }).fill("并排图片")
  await page.getByRole("button", { name: "并排图片的更多操作" }).click()
  await page.getByRole("menuitem", { name: "历史版本" }).click()
  const dialog = page.getByRole("dialog")
  await dialog.getByRole("button", { name: /^版本 1 / }).click()
  await expect(dialog.locator(".node-inlineImage img")).toHaveCount(2)
  await expect(
    dialog.getByRole("button", { name: "调整图片宽度" }),
  ).toHaveCount(0)
  await dialog.getByRole("button", { name: "恢复此版本" }).click()
  await dialog.getByRole("button", { name: "确认恢复" }).click()
  await expect(dialog).toBeHidden()
  await expect(images).toHaveCount(2)
})

test("三张图片中间一张可单独成块，再切回原位并调整宽度", async ({ page }) => {
  await loginForNoteTest(page)
  await page.goto(`/?draft=${crypto.randomUUID()}`)
  const body = page.locator(".tiptap")
  await expect(body).toBeEditable()
  const created = page.waitForResponse(
    (res) => res.url() === `${api}/api/v1/contents` && res.status() === 201,
  )
  await page
    .locator('input[type=file][multiple][accept*="image/png"]')
    .setInputFiles(
      await Promise.all(
        ["a.png", "b.png", "c.png"].map((name) => png(page, 120, name)),
      ),
    )
  const { id } = await (await created).json()
  const middle = body.getByRole("img", { name: "b.png" })
  await choose(page, middle, "独占一行")
  await expect(body.locator(".node-image img")).toHaveAttribute("alt", "b.png")
  await choose(page, middle, "转为行内图片")
  const row = body.locator("p").first()
  await expect(row.locator(".node-inlineImage img")).toHaveCount(3)
  const changed = page.waitForResponse(
    (res) =>
      res.url() === `${api}/api/v1/contents/${id}` &&
      res.request().postData()?.includes('"width":108') === true &&
      res.ok(),
  )
  await row
    .getByRole("button", { name: "调整图片宽度" })
    .nth(1)
    .press("ArrowLeft")
  await changed
  await page.reload()
  await expect(middle).toHaveCSS("width", "108px")
  await expect(row.locator(".node-inlineImage img").nth(1)).toHaveAttribute(
    "alt",
    "b.png",
  )
})

test("图片预览、复制、下载、替换，失败保留原图，删除后可撤销", async ({
  page,
  context,
}) => {
  const { id, body, image, attachment } = await oldNote(page)
  await image.dblclick()
  await expect(page.getByRole("dialog").getByRole("img")).toBeVisible()
  await page.keyboard.press("Escape")
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  await choose(page, image, "复制图片")
  await expect(page.getByText("已复制图片")).toBeVisible()
  expect(
    await page.evaluate(
      async () => (await navigator.clipboard.read())[0].types,
    ),
  ).toContain("image/png")
  const download = page.waitForEvent("download")
  await choose(page, image, "下载图片")
  expect((await download).suggestedFilename()).toBe("旧图片.png")
  async function replace(file: Awaited<ReturnType<typeof png>>) {
    const chooser = page.waitForEvent("filechooser")
    await choose(page, image, "替换图片")
    await (await chooser).setFiles(file)
  }
  await replace({
    name: "bad.png",
    mimeType: "image/png",
    buffer: Buffer.from("invalid"),
  })
  await expect(page.getByText(/请选择符合大小限制/)).toBeVisible()
  await expect(image).toBeVisible()
  const update = saved(page, id)
  await replace(await png(page, 360, "new.png"))
  const next = body.getByRole("img", { name: "new.png" })
  await expect(next).toHaveCSS("width", "120px")
  const ids = (await (await update).json()).attachment_ids
  expect(ids).toHaveLength(1)
  expect(ids).not.toContain(attachment)
  await page.reload()
  await choose(page, next, "删除图片")
  await expect(next).toHaveCount(0)
  await page.keyboard.press("ControlOrMeta+z")
  await expect(next).toBeVisible()
})
