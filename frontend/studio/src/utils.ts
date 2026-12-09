import { isAxiosError } from "axios"
import i18n from "i18next"
import type translations from "@/i18n/en.json"

export function getApiErrorCode(error: unknown): string | undefined {
  if (!isAxiosError(error)) return undefined
  const data = error.response?.data
  const header = error.response?.headers?.["x-error-code"]
  const code = data?.code ?? header ?? data?.detail?.[0]?.type
  return typeof code === "string" ? code : undefined
}

export function getApiErrorMessage(
  error: unknown,
  fallback = i18n.t("apiErrors.unknown"),
): string {
  const code = getApiErrorCode(error)
  const key =
    `apiErrors.${code}` as `apiErrors.${keyof typeof translations.apiErrors}`
  const localized = code ? i18n.t(key, { defaultValue: "" }) : ""
  if (localized) return localized
  if (!isAxiosError(error)) return fallback
  switch (error.response?.status) {
    case undefined:
      return i18n.t("apiErrors.network")
    case 401:
      return i18n.t("apiErrors.session_expired")
    case 403:
      return i18n.t("apiErrors.forbidden")
    case 404:
      return i18n.t("apiErrors.not_found")
    case 409:
      return i18n.t("apiErrors.conflict")
    case 422:
      return i18n.t("apiErrors.validation")
    case 429:
      return i18n.t("apiErrors.rate_limited")
    default:
      return fallback
  }
}

export const handleError = function (
  this: (msg: string) => void,
  error: unknown,
) {
  this(getApiErrorMessage(error))
}

export const getInitials = (name: string): string => {
  return name
    .split(" ")
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase()
}
