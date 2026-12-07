import axios from "axios"
import { client } from "@/client/client.gen"

let accessToken: string | null = null
let pendingRefresh: Promise<boolean> | null = null
const baseURL = import.meta.env.VITE_API_URL ?? ""
const transport = axios.create({ baseURL, withCredentials: true })

export const getAccessToken = () => accessToken
export const setAccessToken = (token: string | null) => {
  accessToken = token
}
export const isLoggedIn = () => accessToken !== null

export function refreshSession(): Promise<boolean> {
  if (!pendingRefresh) {
    pendingRefresh = transport
      .post<{ access_token: string }>("/api/v1/login/refresh")
      .then(({ data }) => {
        accessToken = data.access_token
        return true
      })
      .catch(() => {
        accessToken = null
        return false
      })
      .finally(() => {
        pendingRefresh = null
      })
  }
  return pendingRefresh
}

export async function endSession() {
  await transport.post("/api/v1/login/logout")
  accessToken = null
}

export async function initializeAuth() {
  try {
    localStorage.removeItem("access_token")
  } catch {
    // Session recovery remains available when browser storage is disabled.
  }
  client.setConfig({
    baseURL,
    auth: () => accessToken ?? "",
    withCredentials: true,
  })
  client.instance.interceptors.response.use(undefined, async (error) => {
    const request = error.config
    if (
      error.response?.status === 401 &&
      request &&
      !request._retried &&
      !request.url?.includes("/login/")
    ) {
      request._retried = true
      if (await refreshSession()) {
        request.headers.Authorization = `Bearer ${accessToken}`
        return client.instance(request)
      }
    }
    return Promise.reject(error)
  })
  await refreshSession()
}
