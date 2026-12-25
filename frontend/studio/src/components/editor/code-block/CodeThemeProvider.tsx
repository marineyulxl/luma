import {
  createContext,
  type ReactNode,
  useContext,
  useMemo,
  useState,
} from "react"
import { useTheme } from "@/components/theme-provider"

type CodeTheme = "light" | "dark"
const Context = createContext<{
  resolved: CodeTheme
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
  const [preference, setPreference] = useState<CodeTheme | undefined>(() => {
    try {
      const value = localStorage.getItem(key)
      if (value === "light" || value === "dark") return value
    } catch {
      /* Private browsing can restrict storage. */
    }
    return undefined
  })
  const value = useMemo(
    () => ({
      resolved: preference ?? resolvedTheme,
      change(theme: CodeTheme) {
        setPreference(theme)
        try {
          localStorage.setItem(key, theme)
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
