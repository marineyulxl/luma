import i18n from "i18next"
import { initReactI18next } from "react-i18next"

import en from "./en.json"
import zhCN from "./zh-CN.json"

declare module "i18next" {
  interface CustomTypeOptions {
    resources: { translation: typeof zhCN }
  }
}

const preferenceKey = "luma-language"

function initialLanguage() {
  try {
    return localStorage.getItem(preferenceKey) === "en" ? "en" : "zh-CN"
  } catch {
    return "zh-CN"
  }
}

export function initializeLanguage() {
  i18n.on("languageChanged", (language) => {
    document.documentElement.lang = language
    try {
      localStorage.setItem(preferenceKey, language)
    } catch {
      // The current tab can still switch languages when storage is unavailable.
    }
  })

  return i18n.use(initReactI18next).init({
    lng: initialLanguage(),
    supportedLngs: ["zh-CN", "en"],
    fallbackLng: "zh-CN",
    resources: { "zh-CN": { translation: zhCN }, en: { translation: en } },
    interpolation: { escapeValue: false },
  })
}
