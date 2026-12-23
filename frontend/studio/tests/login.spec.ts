import { expect, test } from "@playwright/test"
import { firstSuperuser, firstSuperuserPassword } from "./config"
import { logInUser, logOutUser } from "./utils/user"

test("登录页首次加载和使用缓存刷新后均能挂载主题与表单", async ({ page }) => {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  page.on("console", (message) => {
    if (message.text().includes("Invalid hook call"))
      errors.push(message.text())
  })

  await page.goto("/login")
  await expect(page.getByTestId("username-input")).toBeEditable()
  await page.reload()
  await expect(page.getByTestId("password-input")).toBeEditable()
  await expect(
    page.getByRole("button", { name: "登录", exact: true }),
  ).toBeEnabled()
  expect(errors).toEqual([])
})

test("登录页提供账号、密码与登录按钮", async ({ page }) => {
  await page.goto("/login")
  await expect(page.getByTestId("username-input")).toBeEditable()
  await expect(page.getByTestId("username-input")).toHaveValue("")
  await expect(page.getByTestId("password-input")).toHaveAttribute(
    "type",
    "password",
  )
  await expect(
    page.getByRole("button", { name: "登录", exact: true }),
  ).toBeVisible()
})

test("首次登录进入全部记录，刷新仍保持会话", async ({ page }) => {
  await logInUser(page, firstSuperuser, firstSuperuserPassword)
  await expect(page.getByRole("heading", { name: "全部记录" })).toBeVisible()
  await page.reload()
  await expect(page.getByRole("heading", { name: "全部记录" })).toBeVisible()
})

test("未填写账号时提示校验错误", async ({ page }) => {
  await page.goto("/login")
  await page.getByTestId("password-input").fill(firstSuperuserPassword)
  await page.getByRole("button", { name: "登录", exact: true }).click()
  await expect(page.getByText("请输入账号", { exact: true })).toBeVisible()
})

test("密码错误显示登录失败", async ({ page }) => {
  await page.goto("/login")
  await page.getByTestId("username-input").fill(firstSuperuser)
  await page.getByTestId("password-input").fill("invalid-password-123")
  await page.getByRole("button", { name: "登录", exact: true }).click()
  await expect(page.getByText("账号或密码错误")).toBeVisible()
})

test("退出后受保护页面跳回登录", async ({ page }) => {
  await logInUser(page, firstSuperuser, firstSuperuserPassword)
  await logOutUser(page)
  await page.goto("/settings")
  await expect(page).toHaveURL("/login")
})

test("退出请求失败时保留当前页面并允许重试", async ({ page }) => {
  await logInUser(page, firstSuperuser, firstSuperuserPassword)
  const logoutUrl = "**/api/v1/login/logout"
  await page.route(logoutUrl, (route) => route.fulfill({ status: 503 }))
  await page.getByTestId("user-menu").click()
  await page.getByRole("menuitem", { name: "退出登录" }).click()
  await expect(page.getByText("退出登录失败，请重试")).toBeVisible()
  await expect(page.getByRole("heading", { name: "全部记录" })).toBeVisible()
  await page.unroute(logoutUrl)
  await logOutUser(page)
  await expect(page).toHaveURL("/login")
})

test("展开和折叠侧栏均可切换语言，刷新保留选择", async ({ page }) => {
  await logInUser(page, firstSuperuser, firstSuperuserPassword)
  await page.getByRole("button", { name: "EN", exact: true }).click()
  await page.getByRole("link", { name: "All records" }).click()
  await expect(page.getByRole("heading", { name: "All records" })).toBeVisible()
  await page.reload()
  await expect(page.getByRole("heading", { name: "All records" })).toBeVisible()
  await page.getByRole("button", { name: "Collapse sidebar" }).click()
  await page.getByRole("button", { name: "Interface language" }).click()
  await page.getByRole("menuitemradio", { name: "中文" }).click()
  await expect(page.getByRole("heading", { name: "全部记录" })).toBeVisible()
})
