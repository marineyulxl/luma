import {
  createContext,
  type ReactNode,
  useContext,
  useMemo,
  useState,
} from "react"
import { useTheme } from "@/components/theme-provider"

export type CodeTheme = "app" | "light" | "dark"
const Context = createContext<{
  preference: CodeTheme
  resolved: "light" | "dark"
  change: (theme: CodeTheme) => void
} | null>(null)

export function CodeThemeProvider({
  ownerId,
  children,
}: {
  ownerId: string
  children: ReactNode
}) {
  const key = `luma:code-theme:${ownerId}`
  const { resolvedTheme } = useTheme()
  const [preference, setPreference] = useState<CodeTheme>(() => {
    try {
      const value = localStorage.getItem(key)
      if (value === "light" || value === "dark") return value
    } catch {
      /* Private browsing can restrict storage. */
    }
    return "app"
  })
  const value = useMemo(
    () => ({
      preference,
      resolved: preference === "app" ? resolvedTheme : preference,
      change(theme: CodeTheme) {
        setPreference(theme)
        try {
          if (theme === "app") localStorage.removeItem(key)
          else localStorage.setItem(key, theme)
        } catch {
          // Keep the in-memory selection when browser storage is unavailable.
        }
      },
    }),
    [key, preference, resolvedTheme],
  )
  return <Context value={value}>{children}</Context>
}

export function useCodeTheme() {
  const context = useContext(Context)
  if (!context) throw new Error("Missing CodeThemeProvider")
  return context
}
