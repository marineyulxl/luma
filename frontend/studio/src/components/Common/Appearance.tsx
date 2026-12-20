import { Check, Monitor, Moon, Sun } from "lucide-react"
import { useLayoutEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { useTheme } from "@/components/theme-provider"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

export const accents = ["default", "blue", "purple", "green", "orange"] as const
export const densities = ["compact", "standard", "roomy"] as const
function usePreference<T extends string>(
  owner: string | undefined,
  name: string,
  choices: readonly T[],
  fallback: T,
) {
  const key = `luma:${name}:${owner}`
  const [value, set] = useState<T>(() => {
    try {
      const stored = localStorage.getItem(key)
      return choices.find((c) => c === stored) ?? fallback
    } catch {
      return fallback
    }
  })
  useLayoutEffect(() => {
    if (!owner) return
    const root = document.documentElement
    const attr = `data-studio-${name}`
    root.setAttribute(attr, value)
    try {
      localStorage.setItem(key, value)
    } catch {
      /* Session only. */
    }
    return () => root.removeAttribute(attr)
  }, [key, name, owner, value])
  return [value, set] as const
}
export function useStudioStyle(owner?: string) {
  const [style, setStyle] = usePreference(
    owner,
    "style",
    ["mac", "minimal"] as const,
    "mac",
  )
  const [accent, setAccent] = usePreference(owner, "accent", accents, "default")
  const [density, setDensity] = usePreference(
    owner,
    "density",
    densities,
    "standard",
  )
  return { style, setStyle, accent, setAccent, density, setDensity }
}

export const modes = { light: Sun, dark: Moon, system: Monitor }
export function Appearance() {
  const { t } = useTranslation()
  const { theme, setTheme } = useTheme()
  const Icon = modes[theme]
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          data-testid="theme-button"
          variant="ghost"
          size="icon"
          title={t("workspace.mode")}
          aria-label={t("workspace.mode")}
        >
          <Icon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side="top"
        align="end"
        sideOffset={8}
        collisionPadding={8}
        className="w-40"
      >
        <DropdownMenuRadioGroup
          value={theme}
          onValueChange={(v) => setTheme(v as typeof theme)}
        >
          {(Object.keys(modes) as (keyof typeof modes)[]).map((mode) => {
            const Glyph = modes[mode]
            return (
              <DropdownMenuRadioItem
                key={mode}
                value={mode}
                data-testid={`${mode}-mode`}
                className="h-9 rounded-lg px-2.5 [&>span]:hidden"
              >
                <Glyph />
                {t(`theme.${mode}`)}
                {theme === mode && (
                  <Check className="ms-auto text-[var(--studio-blue)]" />
                )}
              </DropdownMenuRadioItem>
            )
          })}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
