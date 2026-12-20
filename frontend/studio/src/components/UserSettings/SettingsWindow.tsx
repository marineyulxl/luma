import { Check, LockKeyhole, Palette, UserRound, X } from "lucide-react"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import {
  accents,
  densities,
  modes,
  type useStudioStyle,
} from "@/components/Common/Appearance"
import { useTheme } from "@/components/theme-provider"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog"
import ChangePassword from "./ChangePassword"
import UserInformation from "./UserInformation"
import "./SettingsWindow.css"

type Preference = ReturnType<typeof useStudioStyle>
export function SettingsWindow({
  preference,
  close,
}: {
  preference: Preference
  close: () => void
}) {
  const { t } = useTranslation()
  const sections = [
    { key: "appearance", label: t("theme.label"), icon: Palette },
    { key: "profile", label: t("preferences.profile"), icon: UserRound },
    { key: "security", label: t("preferences.security"), icon: LockKeyhole },
  ]
  const [selected, select] = useState("appearance")
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <DialogContent
        aria-describedby={undefined}
        showCloseButton={false}
        className="settings-window gap-0 overflow-hidden p-0 sm:max-w-[740px]"
      >
        <div className="settings-nav">
          <div className="flex items-center gap-2 px-1 pb-4">
            <DialogClose
              aria-label={t("preferences.close")}
              className="grid size-7 place-items-center rounded-full bg-foreground/5 hover:bg-foreground/10"
            >
              <X className="size-4" />
            </DialogClose>
            <DialogTitle className="text-base">{t("nav.settings")}</DialogTitle>
          </div>
          <nav
            aria-label={t("nav.settings")}
            className="flex gap-1 sm:flex-col"
          >
            {sections.map(({ key, label, icon: Icon }) => (
              <button
                key={key}
                type="button"
                aria-pressed={selected === key}
                onClick={() => select(key)}
              >
                <Icon />
                {label}
              </button>
            ))}
          </nav>
        </div>
        <div className="settings-detail">
          <div hidden={selected !== "appearance"}>
            <AppearancePanel preference={preference} />
          </div>
          <div hidden={selected !== "profile"}>
            <UserInformation />
          </div>
          <div hidden={selected !== "security"}>
            <ChangePassword />
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function AppearancePanel({ preference: p }: { preference: Preference }) {
  const { t } = useTranslation()
  const { theme, setTheme } = useTheme()
  return (
    <>
      <h2 className="mb-6 text-lg font-semibold">{t("theme.label")}</h2>
      <h3 className="mb-3 text-sm font-medium">{t("workspace.style")}</h3>
      <div className="mb-6 grid grid-cols-2 gap-4">
        {(["mac", "minimal"] as const).map((style) => (
          <button
            type="button"
            key={style}
            aria-pressed={p.style === style}
            onClick={() => p.setStyle(style)}
            className="style-tile"
          >
            <span aria-hidden className="style-sample" data-preview={style}>
              <i />
              <i />
              <i />
            </span>
            <span className="mt-2 flex items-center justify-center gap-1 text-sm">
              {style === "mac" ? "macOS" : t("workspace.minimal")}
              {p.style === style && (
                <Check className="size-4 text-[var(--studio-blue)]" />
              )}
            </span>
          </button>
        ))}
      </div>
      <div className="settings-options">
        <div>
          <span>{t("workspace.mode")}</span>
          <div className="choices">
            {(Object.keys(modes) as (keyof typeof modes)[]).map((mode) => {
              const Icon = modes[mode]
              return (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={theme === mode}
                  onClick={() => setTheme(mode)}
                >
                  <Icon />
                  {t(`theme.${mode}`)}
                </button>
              )
            })}
          </div>
        </div>
        <div>
          <span>{t("preferences.accent")}</span>
          <div className="flex gap-2">
            {accents.map((color) => (
              <button
                type="button"
                key={color}
                data-color={color}
                className="swatch"
                title={t(`preferences.${color}`)}
                aria-label={t(`preferences.${color}`)}
                aria-pressed={p.accent === color}
                onClick={() => p.setAccent(color)}
              >
                {p.accent === color && <Check />}
              </button>
            ))}
          </div>
        </div>
        <div>
          <span>{t("preferences.density")}</span>
          <div className="choices">
            {densities.map((d) => (
              <button
                type="button"
                key={d}
                aria-pressed={p.density === d}
                onClick={() => p.setDensity(d)}
              >
                {t(`preferences.${d}`)}
              </button>
            ))}
          </div>
        </div>
      </div>
    </>
  )
}
