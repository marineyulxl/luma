import { expect, test } from "@playwright/test"

test("兼容密码恢复页面使用中文提示", async ({ page }) => {
  await page.goto("/recover-password")
  await expect(page.getByTestId("email-input")).toBeEditable()
  await expect(page.getByRole("button", { name: "发送重置链接" })).toBeVisible()
})

test("重置密码表单拒绝过短的密码", async ({ page }) => {
  await page.goto("/reset-password?token=invalid-token")
  await page.getByTestId("new-password-input").fill("short")
  await page.getByTestId("confirm-password-input").fill("short")
  await page.getByRole("button", { name: "保存新密码" }).click()
  await expect(page.getByTestId("new-password-input")).toHaveAttribute(
    "aria-invalid",
    "true",
  )
})
