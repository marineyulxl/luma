import { expect, type Page } from "@playwright/test"
import { firstSuperuser, firstSuperuserPassword } from "../config"

const api = process.env.VITE_API_URL
export async function loginForNoteTest(page: Page) {
  await page.addInitScript(() => localStorage.setItem("luma-language", "zh-CN"))
  const token = await page.request.post(`${api}/api/v1/login/access-token`, {
    headers: { Origin: process.env.PLAYWRIGHT_BASE_URL! },
    form: { username: firstSuperuser, password: firstSuperuserPassword },
  })
  expect(token.ok()).toBeTruthy()
  return { Authorization: `Bearer ${(await token.json()).access_token}` }
}

export async function directoryCreator(page: Page) {
  const headers = await loginForNoteTest(page)
  return async (path: string, data: Record<string, unknown>) => {
    const response = await page.request.post(`${api}/api/v1/${path}`, {
      headers,
      data: { request_id: crypto.randomUUID(), ...data },
    })
    expect(response.ok()).toBeTruthy()
    return (await response.json()).id as string
  }
}
