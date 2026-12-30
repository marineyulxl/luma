import { expect, test } from "./fixtures"

test("两种风格默认中性灰，简约风格保留自选强调色和选中背景", async ({
  page,
}) => {
  const openSettings = async () => {
    await page.getByTestId("user-menu").click()
    await page.getByRole("menuitem", { name: "设置" }).click()
  }
  const settings = page.getByRole("dialog", { name: "设置" })
  const choose = (name: string) =>
    settings.getByRole("button", { name, exact: true }).click()
  const sample = settings.locator(
    '.style-tile[aria-pressed="true"] .style-sample',
  )
  const active = settings.locator('nav button[aria-pressed="true"]')
  await openSettings()
  await choose("浅色")
  await expect(sample).toHaveCSS("outline-color", "rgb(64, 64, 64)")
  await choose("简约")
  await expect(settings).toHaveCSS("backdrop-filter", "none")
  await expect(sample).toHaveCSS("outline-color", "rgb(64, 64, 64)")
  await choose("深色")
  await expect(sample).toHaveCSS("outline-color", "rgb(222, 222, 222)")
  await expect(active).toHaveCSS("background-color", "rgb(51, 51, 51)")
  await choose("蓝色")
  await expect(sample).toHaveCSS("outline-color", "rgb(156, 191, 255)")
  await choose("紫色")
  await expect(sample).toHaveCSS("outline-color", "rgb(207, 170, 255)")
  await expect(active).not.toHaveCSS("background-color", "rgb(51, 51, 51)")
  await choose("macOS")
  await expect(settings).toHaveCSS("backdrop-filter", /blur\(/)
  await page.emulateMedia({ contrast: "more" })
  await expect(settings).toHaveCSS("backdrop-filter", "none")
  await page.emulateMedia({ contrast: "no-preference" })
  await expect(sample).toHaveCSS("outline-color", "rgb(207, 170, 255)")
  await choose("简约")
  await page.reload()
  await openSettings()
  await expect(sample).toHaveCSS("outline-color", "rgb(207, 170, 255)")
  await choose("浅色")
  await expect(sample).toHaveCSS("outline-color", "rgb(118, 64, 173)")
  await choose("自动")
  await expect(sample).toHaveCSS("outline-color", "rgb(64, 64, 64)")
})

test("分栏阅读、调整宽度、搜索和快速切换时保留输入", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("/records")
  const main = page.getByRole("main")
  const title = page.getByRole("textbox", { name: "标题", exact: true })
  const body = page.locator(".tiptap")
  const index = page.getByRole("complementary", { name: "记录列表" })
  const create = page.getByRole("link", { name: "新建笔记", exact: true })
  const capture = async (name: string) => {
    if (process.env.LUMA_VISUAL_CHECK)
      await page.screenshot({
        animations: "disabled",
        path: testInfo.outputPath(`${name}.png`),
      })
  }
  await expect(main.getByRole("heading", { name: "全部记录" })).toBeVisible()
  await expect(main.locator(".note-placeholder")).toBeVisible()
  await capture("start")
  // 同批重跑共用一个测试库会话，避免与上一轮保存的笔记重名。
  const suffix =
    testInfo.repeatEachIndex || testInfo.retry
      ? ` (${testInfo.repeatEachIndex}-${testInfo.retry})`
      : ""
  const study = `设计一间书房${suffix}`
  const walk = `周末的散步路线${suffix}`
  const journal = `关于日常的记录${suffix}`
  const reading = `阅读清单${suffix}`
  for (const [name, text] of [
    [study, "留一整面墙给书，窗边放一把能坐上整个下午的椅子。"],
    [reading, "重读《看不见的城市》，再找找关于建筑与记忆的书。"],
    [walk, "沿着老街走到码头，经过花店和邮局，再从河堤回家。"],
    [journal, "清晨，阳光从百叶窗的缝隙里透进来，桌面上的光影慢慢移向书架。"],
  ]) {
    await create.click()
    await expect(index).toHaveCount(0)
    await title.fill(name)
    await body.fill(text)
    await page.keyboard.press("ControlOrMeta+s")
    await expect(
      page.getByRole("status").filter({ hasText: /已保存/ }),
    ).toBeVisible()
  }
  await page.getByRole("link", { name: "全部记录", exact: true }).click()
  const first = index.getByRole("link", { name: journal, exact: true })
  const second = index.getByRole("link", {
    name: walk,
    exact: true,
  })
  await expect(first).toContainText("百叶窗")
  await first.click()
  await expect(title).toHaveText(journal)
  await expect(first).toHaveAttribute("data-selected", "true")
  await expect(index).toBeVisible()
  await capture("open")
  await page.getByRole("button", { name: "EN", exact: true }).click()
  await expect(main.getByRole("heading", { name: "All records" })).toBeVisible()
  await page.getByRole("button", { name: "中文", exact: true }).click()
  const palette = page.getByTestId("theme-button")
  await palette.click()
  const modes = page.getByRole("menu")
  await expect(modes).toHaveAttribute("data-side", "top")
  await expect(modes.getByRole("menuitemradio")).toHaveCount(3)
  await modes.evaluate(async (node) => {
    await Promise.all(
      node.getAnimations().map((animation) => animation.finished),
    )
  })
  await capture("modes")
  const trigger = (await palette.boundingBox())!
  const popup = (await modes.boundingBox())!
  expect(
    Math.abs(popup.x + popup.width - trigger.x - trigger.width),
  ).toBeLessThan(2)
  expect(Math.abs(trigger.y - popup.y - popup.height - 8)).toBeLessThan(2)
  await page.keyboard.press("Escape")
  await page.getByTestId("user-menu").click()
  await expect(page.getByRole("menuitem", { name: "回收站" })).toBeEnabled()
  await capture("account")
  await page.getByRole("menuitem", { name: "设置" }).click()
  await expect(page.getByRole("dialog", { name: "设置" })).toBeVisible()
  await capture("settings")
  await page.getByRole("button", { name: "紫色" }).click()
  await page.getByRole("button", { name: "紧凑" }).click()
  await page.getByRole("button", { name: "简约" }).click()
  await expect(page.locator("html")).toHaveAttribute(
    "data-studio-style",
    "minimal",
  )
  await page.reload()
  await expect(title).toHaveText(journal)
  await expect(page.locator("html")).toHaveAttribute(
    "data-studio-style",
    "minimal",
  )
  await capture("minimal")
  await page.keyboard.press("ControlOrMeta+,")
  await expect(page.getByRole("button", { name: "紫色" })).toHaveAttribute(
    "aria-pressed",
    "true",
  )
  await page.getByRole("button", { name: "macOS" }).click()
  await page.getByRole("button", { name: "个人资料" }).click()
  await expect(page.getByText("邮箱", { exact: true })).toBeVisible()
  await page.keyboard.press("Escape")
  await first.press("ArrowDown")
  await expect(title).toHaveText(walk)
  await body.fill("午后从东岸出发。")
  await first.click()
  await expect(title).toHaveText(journal)
  await second.click()
  await expect(body).toHaveText("午后从东岸出发。")
  const divider = page.getByRole("separator", { name: "调整笔记列表宽度" })
  const before = await index.boundingBox()
  await divider.press("ArrowRight")
  expect((await index.boundingBox())!.width).toBeGreaterThan(before!.width)
  const box = (await divider.boundingBox())!
  await page.mouse.move(box.x + 4, box.y + 80)
  await page.mouse.down()
  await page.mouse.move(box.x + 34, box.y + 80, { steps: 5 })
  await page.mouse.up()
  expect((await index.boundingBox())!.width).toBeGreaterThan(before!.width + 30)
  await divider.press("Enter")
  await page.getByRole("button", { name: "专注写作" }).click()
  await expect(index).toBeHidden()
  await expect(body).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(index).toBeVisible()
  await page.setViewportSize({ width: 900, height: 780 })
  await expect(index).toBeHidden()
  await expect(body).toBeVisible()
  await page.setViewportSize({ width: 1024, height: 780 })
  await expect(index).toBeVisible()
  await page.setViewportSize({ width: 1440, height: 900 })
  await index.getByRole("link", { name: study }).click()
  await expect(title).toHaveText(study)
  await page.keyboard.press("ControlOrMeta+k")
  const dialog = page.getByRole("dialog")
  const search = dialog.getByRole("searchbox")
  await search.fill(`书房${suffix}`)
  await expect(dialog.getByRole("link", { name: reading })).toHaveCount(0)
  await expect(dialog.getByRole("link", { name: study })).toBeVisible()
  await capture("search")
  await search.press("Enter")
  await expect(title).toHaveText(study)
  await expect(index).toHaveCount(0)
  await page.goto("/")
  await expect(title).toHaveText(study)
  await expect(index).toHaveCount(0)
  await page.getByTestId("theme-button").click()
  await page.getByTestId("dark-mode").click()
  await expect(page.locator("html")).toHaveClass(/dark/)
  await capture("dark")
  for (const width of [1024, 900, 390, 320]) {
    await page.setViewportSize({ width, height: 780 })
    await expect(body).toBeVisible()
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width)
    await capture(`width-${width}`)
  }
  await page.getByRole("link", { name: "返回列表" }).click()
  await expect(first).toBeVisible()
  await capture("phone")
})

test("离开时保存失败可以取消切换并重试", async ({ page }) => {
  await expect(page.getByTestId("user-menu")).toBeVisible()
  await page.goto("/records")
  await page.getByRole("link", { name: "新建笔记", exact: true }).click()
  const url = "**/api/v1/contents"
  await page.route(url, (route) =>
    route.request().method() === "POST"
      ? route.fulfill({ status: 503 })
      : route.continue(),
  )
  const title = page.getByRole("textbox", { name: "标题", exact: true })
  await title.fill("保留这段输入")
  const prompt = page.waitForEvent("dialog")
  const attempt = page
    .getByRole("link", { name: "全部记录", exact: true })
    .click()
  await (await prompt).dismiss()
  await attempt
  await expect(title).toHaveText("保留这段输入")
  await page.unroute(url)
  await page.getByRole("button", { name: "重试", exact: true }).click()
  await expect(
    page.getByRole("status").filter({ hasText: /已保存/ }),
  ).toBeVisible()
})

test("手机侧栏关闭后保留简约风格", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto("/records")
  await page.getByRole("button", { name: "展开或收起目录" }).click()
  await page.getByTestId("user-menu").click()
  await page.getByRole("menuitem", { name: "设置" }).click()
  await page.getByRole("button", { name: "简约" }).click()
  await expect(page.locator("[data-slot=dropdown-menu-content]")).toHaveCount(0)
  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await expect(page.locator("html")).toHaveAttribute(
    "data-studio-style",
    "minimal",
  )
})
