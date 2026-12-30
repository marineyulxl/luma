import { expect, test } from "@playwright/test"

test("未登录访问工作区或缺少重置令牌时返回登录页", async ({ page }) => {
  await page.route("**/api/**", (route) =>
    route.fulfill({ status: 401, json: {} }),
  )
  for (const path of [
    "/records",
    "/admin",
    "/chat",
    "/n/invalid",
    "/reset-password",
  ]) {
    await page.goto(path)
    await expect(page).toHaveURL(/\/login$/)
    await expect(page.getByTestId("username-input")).toBeEditable()
  }
  await page.goto("/reset-password?token=test")
  await expect(page.locator('input[type="password"]').first()).toBeEditable()
})

test("已登录普通账号离开访客页且不能进入管理页", async ({ page }) => {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith("/login/refresh"))
      return route.fulfill({ json: { access_token: "test" } })
    if (path.endsWith("/users/me"))
      return route.fulfill({
        json: {
          id: "018f6228-f813-734f-92dc-924c61445eb1",
          username: "reader",
          is_superuser: false,
        },
      })
    if (path.endsWith("/contents/outline"))
      return route.fulfill({ json: { notes: [] } })
    return route.fulfill({ json: { items: [], next_cursor: null } })
  })
  for (const path of [
    "/login",
    "/recover-password",
    "/reset-password?token=test",
    "/admin",
    "/chat",
  ]) {
    await page.goto(path)
    await expect(page).toHaveURL(/\/records$/)
    await expect(page.locator('a[href="/records"]').first()).toBeVisible()
  }
  await expect(page.getByRole("link", { name: "新对话" })).toHaveCount(0)
  expect(errors).toEqual([])
})
