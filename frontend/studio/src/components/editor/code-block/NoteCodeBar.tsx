import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Ellipsis,
  Maximize2,
  Minimize2,
} from "lucide-react"
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useCopyToClipboard } from "@/hooks/useCopyToClipboard"
import { type CodeTheme, useCodeTheme } from "./CodeThemeProvider"
import { codeLanguages, findLanguage } from "./noteCodeLanguages"
import "./NoteCodeBlock.css"

export type CodeSettings = {
  theme: "dark" | "light"
  lines: boolean
  wrap: boolean
  label: string
}

export function NoteCodeBar({
  language,
  block,
  collapsed,
  setCollapsed,
  configure,
  changeLanguage,
  focusCode,
  read,
}: {
  language: string
  block: HTMLElement
  collapsed: boolean
  setCollapsed: (value: boolean) => void
  configure: (settings: CodeSettings) => void
  changeLanguage: (value: string) => void
  focusCode: () => boolean
  read: () => string
}) {
  const { t } = useTranslation()
  const { preference, resolved, change } = useCodeTheme()
  const [lines, setLines] = useState(true)
  const [full, setFull] = useState(false)
  const [copiedText, copy] = useCopyToClipboard()
  const copied = copiedText !== null
  const [wrap, setWrap] = useState(false)
  const restoreFocus = useRef(false)
  const menu = useRef<HTMLDivElement>(null)
  const themes: [CodeTheme, string][] = [
    ["app", t("note.codeBlock.follow")],
    ["light", t("theme.light")],
    ["dark", t("theme.dark")],
  ]
  function resumeEditing() {
    restoreFocus.current = true
  }
  function closeMenu(event: Event) {
    if (!restoreFocus.current) return
    restoreFocus.current = false
    // Let the menu restore its trigger when the code field is collapsed.
    if (focusCode()) event.preventDefault()
  }
  const known = findLanguage(language)
  const currentLanguage = known?.value ?? language
  useLayoutEffect(() => {
    block.dataset.theme = resolved
    configure({
      theme: resolved,
      lines,
      wrap,
      label: t("note.codeBlock.editor"),
    })
  }, [block, configure, resolved, lines, wrap, t])
  useLayoutEffect(() => {
    block.classList.toggle("is-fullscreen", full)
  }, [block, full])
  useEffect(() => {
    if (!full) return
    function exitFullscreen(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.isComposing || event.defaultPrevented)
        return
      event.stopPropagation()
      setFull(false)
    }
    function leaveBlock(event: FocusEvent) {
      if (
        event.target instanceof Node &&
        !block.contains(event.target) &&
        !menu.current?.contains(event.target)
      )
        setFull(false)
    }
    document.addEventListener("focusin", leaveBlock)
    document.addEventListener("keydown", exitFullscreen)
    return () => {
      document.removeEventListener("focusin", leaveBlock)
      document.removeEventListener("keydown", exitFullscreen)
    }
  }, [block, full])
  async function copyCode() {
    if (!(await copy(read()))) toast.error(t("note.codeBlock.failed"))
  }
  const foldLabel = t(
    collapsed ? "note.codeBlock.expand" : "note.codeBlock.collapse",
  )
  const fullLabel = t(
    full ? "note.codeBlock.exit" : "note.codeBlock.fullscreen",
  )
  const copyLabel = t(copied ? "note.codeBlock.copied" : "note.codeBlock.copy")
  return (
    <>
      {collapsed && (
        <Button
          variant="ghost"
          size="icon-sm"
          type="button"
          aria-label={foldLabel}
          aria-expanded={false}
          onClick={() => {
            setCollapsed(false)
            focusCode()
          }}
        >
          <ChevronRight />
        </Button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            className="me-auto min-w-0 max-w-48 shrink gap-1 text-[13px] data-[state=open]:bg-accent"
            aria-label={t("note.format.codeLanguage")}
          >
            <span className="truncate">
              {known?.label ?? (language || t("note.format.plainCode"))}
            </span>
            <ChevronDown />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          ref={menu}
          align="start"
          className="z-[90] max-h-72"
          onCloseAutoFocus={closeMenu}
        >
          <DropdownMenuRadioGroup
            value={currentLanguage}
            onValueChange={(value) => {
              if (value !== currentLanguage) changeLanguage(value)
              resumeEditing()
            }}
          >
            <DropdownMenuRadioItem value="">
              {t("note.format.plainCode")}
            </DropdownMenuRadioItem>
            {language && !known && (
              <DropdownMenuRadioItem value={language}>
                {language}
              </DropdownMenuRadioItem>
            )}
            {codeLanguages.map(({ value, label }) => (
              <DropdownMenuRadioItem key={value} value={value}>
                {label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <Button
        variant="ghost"
        size="icon-sm"
        type="button"
        className="code-action"
        aria-label={copyLabel}
        title={copyLabel}
        onClick={copyCode}
      >
        {copied ? <Check /> : <Copy />}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            type="button"
            className="code-action data-[state=open]:bg-accent"
            aria-label={t("note.codeBlock.more")}
          >
            <Ellipsis />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          ref={menu}
          align="end"
          className="z-[90] min-w-44"
          onCloseAutoFocus={closeMenu}
        >
          <DropdownMenuLabel>{t("note.codeBlock.theme")}</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={preference}>
            {themes.map(([value, label]) => (
              <DropdownMenuRadioItem
                key={value}
                value={value}
                onSelect={() => {
                  change(value)
                  resumeEditing()
                }}
              >
                {label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          <DropdownMenuCheckboxItem
            checked={lines}
            onCheckedChange={setLines}
            onSelect={resumeEditing}
          >
            {t("note.codeBlock.showLines")}
          </DropdownMenuCheckboxItem>
          <DropdownMenuCheckboxItem
            checked={wrap}
            onCheckedChange={setWrap}
            onSelect={resumeEditing}
          >
            {t("note.codeBlock.wrap")}
          </DropdownMenuCheckboxItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={() => {
              setFull(false)
              setCollapsed(!collapsed)
              if (collapsed) resumeEditing()
            }}
          >
            {collapsed ? <ChevronRight /> : <ChevronDown />}
            {foldLabel}
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => {
              setCollapsed(false)
              setFull(!full)
              resumeEditing()
            }}
          >
            {full ? <Minimize2 /> : <Maximize2 />}
            {fullLabel}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  )
}
