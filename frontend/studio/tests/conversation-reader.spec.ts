import { expect, test } from "./fixtures"
import { loginForNoteTest } from "./utils/notes"

test.use({ authenticated: false })
test("从笔记与搜索核对原消息，关闭后保留搜索", async ({ page }) => {
  const headers = await loginForNoteTest(page)
  const api = `${process.env.VITE_API_URL}/api/v1`
  const account = await page.request.get(`${api}/users/me`, { headers })
  const clip = await page.request.post(`${api}/imports/extension`, {
    headers,
    data: {
      account_id: (await account.json()).id,
      request_id: crypto.randomUUID(),
      page_id: crypto.randomUUID(),
      platform: "chatgpt",
      title: "阅读测试",
      messages: [
        { role: "user", text: "如何输出？" },
        {
          role: "assistant",
          gap: true,
          text: "**调用示例**\n\n```python\nprint(42)\n```\n<img src=x>",
        },
        {
          role: "assistant",
          text: "每日学习\n练习\n60m120m30m30m",
          layout: [
            [0, 4, "h2", 0, ""],
            [5, 21, "card", 0, ""],
            [5, 7, "row", 0, ""],
            [5, 5, "unchecked", 0, ""],
            [5, 7, "strong", 0, ""],
            [8, 21, "row", 0, ""],
            [8, 11, "bar", 250, "6688bb"],
            [11, 15, "bar", 500, "448877"],
            [15, 18, "bar", 125, "9966aa"],
            [18, 21, "bar", 125, "cc9944"],
          ],
        },
        {
          role: "assistant",
          text: "卡片示例",
          html: '<section style="padding:12px;border:1px solid #cccccc"><strong>卡片示例</strong></section>',
          editable: {
            content: [
              {
                type: "paragraph",
                content: [{ type: "text", text: "卡片示例" }],
              },
            ],
          },
        },
      ],
    },
  })
  expect(clip.ok()).toBeTruthy()
  await page.goto(`/n/${(await clip.json()).content_id}`)
  await expect(page.getByRole("button", { name: "查看原对话" })).toBeVisible({
    timeout: 15000,
  })
  const block = page.locator(".tiptap .conversation-layout").first()
  await expect(block.locator(".clip-h2")).toHaveText("每日学习")
  await expect(block.locator(".clip-card .clip-bar")).toHaveCount(4)
  await expect(block.locator(".clip-unchecked")).toBeVisible()
  await expect(block.locator("strong")).toHaveText("练习")
  await page.reload()
  await expect(block.locator(".clip-bar").nth(1)).toHaveCSS(
    "background-color",
    "rgb(68, 136, 119)",
  )
  await page.getByRole("button", { name: "查看原对话" }).click()
  const dialog = page.getByRole("dialog")
  await expect(dialog.locator("article[data-turn]")).toHaveCount(4)
  await expect(
    dialog.getByTestId("html-snapshot").locator("strong"),
  ).toHaveText("卡片示例")
  await expect(dialog.locator(".clip-bar")).toHaveCount(4)
  await expect(dialog.locator("pre code")).toHaveText("print(42)")
  await expect(dialog.locator("img")).toHaveCount(0)
  await expect(dialog.getByText("中间有未收藏的消息")).toBeVisible()
  await page.keyboard.press("Escape")
  await page.keyboard.press("ControlOrMeta+k")
  // The extension does not yet supply parent IDs. Exercise the reader contract.
  await page.route("**/conversations/by-note/*", async (route) => {
    const response = await route.fetch()
    const data = await response.json()
    const [question, answer] = data[0].messages
    question.external_id = "question"
    answer.parent_id = "question"
    data[0].messages.push({
      ...answer,
      id: crypto.randomUUID(),
      text: "另一个回答",
    })
    await route.fulfill({ response, json: data })
  })
  await page.getByRole("searchbox").fill("调用示例")
  await page.getByRole("button", { name: /调用示例/ }).click()
  await expect(page.locator('article[aria-current="true"]')).toContainText(
    "print(42)",
  )
  const current = page.locator('article[aria-current="true"]')
  await expect(current).not.toHaveCSS("box-shadow", "none")
  await current.getByRole("button", { name: "上级消息" }).click()
  await expect(current).toContainText("如何输出")
  await current.getByRole("button", { name: "回复 2" }).click()
  await expect(current).toContainText("另一个回答")
  await page.keyboard.press("Escape")
  await expect(page.getByRole("searchbox")).toHaveValue("调用示例")
})
