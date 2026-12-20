import { Globe } from "lucide-react"
import { useTranslation } from "react-i18next"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

const languages = [
  { code: "zh-CN", short: "中文", label: "中文" },
  { code: "en", short: "EN", label: "English" },
] as const

export function LanguageSwitch() {
  const { i18n, t } = useTranslation()

  return (
    <>
      <fieldset
        aria-label={t("language.label")}
        className="language-switch flex whitespace-nowrap rounded-[9px] border p-0.5 group-data-[collapsible=icon]:hidden"
      >
        {languages.map(({ code, short }) => (
          <button
            key={code}
            type="button"
            lang={code}
            aria-pressed={i18n.language === code}
            onClick={() => void i18n.changeLanguage(code)}
            className="min-h-6 rounded-[7px] px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm"
          >
            {short}
          </button>
        ))}
      </fieldset>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="hidden size-8 group-data-[collapsible=icon]:inline-flex"
            aria-label={t("language.label")}
            title={t("language.label")}
          >
            <Globe aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="right" align="end">
          <DropdownMenuRadioGroup
            value={i18n.language}
            onValueChange={(code) => void i18n.changeLanguage(code)}
          >
            {languages.map(({ code, label }) => (
              <DropdownMenuRadioItem key={code} value={code} lang={code}>
                {label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  )
}
