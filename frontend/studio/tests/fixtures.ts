import { test as base } from "@playwright/test"
import { firstSuperuser, firstSuperuserPassword } from "./config"
import { logInUser } from "./utils/user"

export const test = base.extend<{ authenticated: boolean }>({
  authenticated: [true, { option: true }],
  page: async ({ page, authenticated }, use) => {
    if (authenticated) {
      await logInUser(page, firstSuperuser, firstSuperuserPassword)
    }
    await use(page)
  },
})

export { expect } from "@playwright/test"
