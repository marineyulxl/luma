import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { useTranslation } from "react-i18next"
import { useSidebar } from "@/components/ui/sidebar"
import { usePlacement } from "./PlacementProvider"

// Keep the title and save queue in the editor even though the input lives in the tree.
export function DraftNameInput({
  slot,
  title,
  onRename,
  onConfirm,
}: {
  slot: HTMLDivElement
  title: string
  onRename: (name: string) => void
  onConfirm: () => void
}) {
  const { t } = useTranslation()
  const { activeId, tree, setKeepDraftRow } = usePlacement()
  const { isMobile, setOpenMobile } = useSidebar()
  const input = useRef<HTMLInputElement>(null)
  const [focused, setFocused] = useState(false)
  const savedTitle = activeId ? tree.notes.get(activeId)?.title : undefined
  // The first POST may finish with an earlier title while a PATCH is queued.
  const keepRow = focused || title !== (savedTitle ?? "")
  useLayoutEffect(() => {
    setKeepDraftRow(keepRow)
    return () => setKeepDraftRow(false)
  }, [keepRow, setKeepDraftRow])

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (!input.current || !slot.getClientRects().length) return
      input.current.scrollIntoView({ block: "nearest" })
      if (!isMobile && !input.current.value) input.current.focus()
    })
    return () => cancelAnimationFrame(frame)
  }, [slot, isMobile])

  return createPortal(
    <input
      ref={input}
      className="tree-name"
      aria-label={t("placement.draftName")}
      placeholder={t("nav.newNote")}
      value={title}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onChange={(event) => onRename(event.currentTarget.value)}
      onKeyDown={(event) => {
        if (event.key !== "Enter" || event.nativeEvent.isComposing) return
        event.preventDefault()
        if (isMobile) setOpenMobile(false)
        onConfirm()
      }}
    />,
    slot,
  )
}
