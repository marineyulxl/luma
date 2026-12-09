import data from "@emoji-mart/data"
import chineseLabels from "@emoji-mart/data/i18n/zh.json"
import { Picker } from "emoji-mart"
import { useEffect, useEffectEvent, useRef } from "react"
import { useTranslation } from "react-i18next"

import { useTheme } from "@/components/theme-provider"

export default function DirectoryEmojiPicker({
  onSelect,
}: {
  onSelect: (emoji: string) => void
}) {
  const container = useRef<HTMLDivElement>(null)
  const { i18n } = useTranslation()
  const { resolvedTheme } = useTheme()
  const chinese = i18n.resolvedLanguage === "zh-CN"
  const select = useEffectEvent((emoji: { native: string }) => {
    onSelect(emoji.native)
  })

  useEffect(() => {
    const host = container.current
    if (!host) return
    // Use bundled data and native glyphs so the picker works offline.
    const picker = new Picker({
      data,
      i18n: chinese ? chineseLabels : undefined,
      locale: chinese ? "zh" : "en",
      theme: resolvedTheme,
      set: "native",
      dynamicWidth: true,
      emojiButtonSize: 32,
      emojiSize: 22,
      navPosition: "bottom",
      previewPosition: "none",
      skinTonePosition: "search",
      onEmojiSelect: (emoji: { native: string }) => select(emoji),
    })
    if (!(picker instanceof HTMLElement)) return
    host.append(picker)
    return () => picker.remove()
  }, [chinese, resolvedTheme])

  return (
    <div
      ref={container}
      className="min-w-0 [&>em-emoji-picker]:h-[min(21rem,55dvh)] [&>em-emoji-picker]:w-full [&>em-emoji-picker]:[--border-radius:0px] [&>em-emoji-picker]:[--font-size:13px] [&>em-emoji-picker]:[--shadow:none]"
    />
  )
}
