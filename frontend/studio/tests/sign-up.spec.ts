import { expect, test } from "@playwright/test"

test("登录页不提供公开注册与邮件找回入口", async ({ page }) => {
  await page.goto("/login")
  await expect(
    page.getByRole("link", { name: /注册|Sign Up|找回密码|Forgot/ }),
  ).toHaveCount(0)
})

test("旧注册路由不再提供注册表单", async ({ page }) => {
  await page.goto("/signup")
  await expect(page.getByTestId("confirm-password-input")).toHaveCount(0)
  await expect(page.getByRole("button", { name: /注册|Sign Up/ })).toHaveCount(
    0,
  )
})
