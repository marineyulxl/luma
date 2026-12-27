import { expect, type Page, test } from "@playwright/test"
import { directoryCreator } from "./utils/notes"

function directory(page: Page) {
  const sidebar = page.locator('[data-sidebar="sidebar"]')
  const link = (name: string) =>
    sidebar.getByRole("link", { name, exact: true })
  const toggle = (name: string) =>
    sidebar.getByRole("button", { name, exact: true })
  const drag = async (
    from: string,
    to: string,
    edge: "before" | "after" | "inside" | "invalid",
    cancel = false,
  ) => {
    await link(from).scrollIntoViewIfNeeded()
    await link(to).scrollIntoViewIfNeeded()
    const a = (await link(from).boundingBox())!
    const b = (await link(to).boundingBox())!
    await page.mouse.move(a.x + 20, a.y + a.height / 2)
    await page.mouse.down()
    await page.mouse.move(
      b.x + 36,
      b.y +
        (edge === "before"
          ? 3
          : edge === "after"
            ? b.height - 3
            : b.height / 2),
      { steps: 6 },
    )
    await expect(page.locator(".placement-ghost")).toBeVisible()
    if (edge === "invalid")
      await expect(sidebar.locator("[data-insert]")).toHaveCount(0)
    else
      await expect(link(to).locator("..")).toHaveAttribute("data-insert", edge)
    if (cancel) await page.keyboard.press("Escape")
    await page.mouse.up()
    await expect(page.locator(".placement-ghost")).toHaveCount(0)
  }
  return { sidebar, link, toggle, drag }
}

test("顶层与子文件夹排序、跨层移动和展开状态在刷新后保留", async ({ page }) => {
  const create = await directoryCreator(page)
  const rootFolder = await create("folders", { name: "排序甲" })
  await create("folders", { name: "排序乙" })
  const a = await create("folders", { parent_id: rootFolder, name: "目录甲" })
  await create("folders", { parent_id: rootFolder, name: "目录乙" })
  await create("folders", { parent_id: rootFolder, name: "目录丙" })
  await create("folders", { name: "目录下级", parent_id: a })
  const { sidebar, link, toggle, drag } = directory(page)
  const roots = sidebar
    .locator('[data-directory-key^="f:"] a')
    .filter({ hasText: /排序[甲乙]/ })
  const rows = sidebar
    .locator('[data-directory-key^="f:"] a')
    .filter({ hasText: /^目录/ })
  await page.goto(`/f/${rootFolder}`)
  await toggle("排序甲").click()
  await toggle("目录甲").click()
  await drag("排序乙", "排序甲", "before")
  await expect(roots).toHaveText(["排序乙", "排序甲"])
  await drag("目录甲", "目录丙", "after")
  await expect(rows).toHaveText(["目录乙", "目录丙", "目录甲", "目录下级"])
  await expect(
    page.getByRole("region", { name: "子文件夹" }).getByRole("link"),
  ).toHaveText(["目录乙", "目录丙", "目录甲"])
  await drag("目录甲", "目录乙", "inside")
  await expect(toggle("目录乙")).toHaveAttribute("aria-expanded", "true")
  await expect(rows).toHaveText(["目录乙", "目录甲", "目录下级", "目录丙"])
  await expect(page).toHaveURL(new RegExp(`f/${rootFolder}`))
  await page.reload()
  await expect(roots).toHaveText(["排序乙", "排序甲"])
  await expect(rows).toHaveText(["目录乙", "目录甲", "目录下级", "目录丙"])
  await drag("目录丙", "目录甲", "before")
  await expect(rows).toHaveText(["目录乙", "目录丙", "目录甲", "目录下级"])
  await drag("目录甲", "排序甲", "inside")
  await expect(link("目录甲").locator("..")).toHaveCSS(
    "padding-inline-start",
    "14px",
  )
  await toggle("目录乙").click()
  await page.reload()
  await expect(toggle("目录乙")).toHaveAttribute("aria-expanded", "false")
  await expect(rows).toHaveText(["目录乙", "目录甲", "目录下级"])
})

test("允许跨层移动，拒绝后代与自身，取消不保存，版本冲突后重新读取", async ({
  page,
}) => {
  const create = await directoryCreator(page)
  const rootFolder = await create("folders", { name: "拖动测试" })
  await create("folders", { name: "外部文件夹" })
  const path = "folders"
  const root = await create(path, { parent_id: rootFolder, name: "父级" })
  await create(path, { name: "子级", parent_id: root })
  await create(path, { parent_id: rootFolder, name: "相邻" })
  await page.goto("/records")
  const { toggle, drag, sidebar } = directory(page)
  await toggle("拖动测试").click()
  await toggle("父级").click()
  let writes = 0
  await page.route("**/api/v1/folders/*", (route) => {
    if (route.request().method() !== "PATCH") return route.continue()
    writes++
    return route.fulfill({ status: 409, json: { code: "order_conflict" } })
  })
  await drag("父级", "父级", "invalid")
  await drag("父级", "子级", "invalid")
  await drag("父级", "外部文件夹", "inside", true)
  await drag("父级", "相邻", "inside", true)
  expect(writes).toBe(0)
  const reload = page.waitForResponse((r) => r.url().includes(`/${path}?`))
  await drag("父级", "相邻", "inside")
  await expect(page.getByText("目录顺序已变更，请刷新")).toBeVisible()
  await reload
  expect(writes).toBe(1)
  await expect(
    sidebar
      .locator('[data-directory-key^="f:"] a')
      .filter({ hasText: /^(父级|子级|相邻)$/ }),
  ).toHaveText(["父级", "子级", "相邻"])
})

test("手动收起当前笔记的上级后刷新仍保持收起", async ({ page }) => {
  const create = await directoryCreator(page)
  const folder_id = await create("folders", { name: "折叠偏好" })
  const note = await create("contents", { folder_id, title: "保持原位" })
  await page.goto(`/n/${note}`)
  const { toggle } = directory(page)
  await expect(toggle("折叠偏好")).toHaveAttribute("aria-expanded", "true")
  await toggle("折叠偏好").click()
  await page.reload()
  await expect(
    page.getByRole("textbox", { name: "标题", exact: true }),
  ).toHaveText("保持原位")
  await expect(toggle("折叠偏好")).toHaveAttribute("aria-expanded", "false")
})

test.describe("触屏目录", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })
  test("从图标拖入文件夹，关闭再打开抽屉保留展开路径", async ({ page }) => {
    const create = await directoryCreator(page)
    const rootFolder = await create("folders", { name: "触屏文件夹" })
    const path = "folders"
    await create(path, { parent_id: rootFolder, name: "素材" })
    await create(path, { parent_id: rootFolder, name: "归档" })
    await page.goto("/records")
    const { link, toggle } = directory(page)
    const drawer = page.getByRole("button", { name: "展开或收起目录" })
    await drawer.click()
    await toggle("触屏文件夹").click()
    const grip = link("素材").locator(".directory-grip")
    await link("归档").evaluate((row) =>
      row.scrollIntoView({ block: "center" }),
    )
    await expect(grip).toBeInViewport({ ratio: 1 })
    await expect(link("归档")).toBeInViewport({ ratio: 1 })
    const start = (await grip.boundingBox())!
    const end = (await link("归档").boundingBox())!
    const session = await page.context().newCDPSession(page)
    const x = start.x + start.width / 2
    const y = start.y + start.height / 2
    await session.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y }],
    })
    await session.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x, y: end.y + end.height / 2 }],
    })
    await expect(link("归档").locator("..")).toHaveAttribute(
      "data-insert",
      "inside",
    )
    await session.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    })
    await expect(toggle("归档")).toHaveAttribute("aria-expanded", "true")
    await page.keyboard.press("Escape")
    await drawer.click()
    await expect(link("素材")).toBeVisible()
    await expect(toggle("归档")).toHaveAttribute("aria-expanded", "true")
  })
})

test("知识库的顶层与子文件夹可互相移动，文件夹链接保持不变", async ({
  page,
}) => {
  const create = await directoryCreator(page)
  const parent = await create("folders", { name: "归属甲" })
  const child = await create("folders", { name: "归属乙" })
  await create("folders", { name: "归属丙", parent_id: child })
  const { sidebar, link, drag } = directory(page)
  await page.goto(`/f/${child}`)
  await expect(sidebar.getByText("知识库", { exact: true })).toBeVisible()
  await expect(link("归属甲")).toHaveAttribute("href", `/f/${parent}`)
  const crumbs = page.getByRole("navigation", { name: "目录路径" })
  await drag("归属乙", "归属甲", "inside")
  await expect(crumbs.getByRole("link")).toHaveText(["归属甲", "归属乙"])
  await link("归属乙").click({ button: "right" })
  await page.getByRole("menuitem", { name: "移动到" }).click()
  const picker = page.locator(".place-picker")
  await expect(
    picker.getByRole("button", { name: /归属乙|归属丙/ }),
  ).toHaveCount(0)
  await picker.getByRole("button", { name: "移到顶层" }).click()
  await expect(crumbs.getByRole("link")).toHaveText(["归属乙"])
  await page.reload()
  await expect(crumbs.getByRole("link")).toHaveText(["归属乙"])
  await expect(page).toHaveURL(new RegExp(`/f/${child}$`))
  await page.goto("/")
  await expect(page).toHaveURL(new RegExp(`/f/${child}$`))
})
