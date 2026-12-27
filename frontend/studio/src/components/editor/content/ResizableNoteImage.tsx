import { useRef, useState } from "react"
import { useTranslation } from "react-i18next"

export function ResizableNoteImage({
  src,
  alt,
  width,
  selected,
  onResize,
}: {
  src: string
  alt: string
  width: number | null
  selected: boolean
  onResize?: (width: number | null) => void
}) {
  const { t } = useTranslation()
  const frame = useRef<HTMLDivElement>(null)
  const drag = useRef<{ start: number; width: number } | null>(null)
  const [preview, setPreview] = useState<number>()

  function constrain(value: number) {
    const available = frame.current!.parentElement!.clientWidth
    return Math.min(available, Math.max(24, Math.round(value)))
  }

  return (
    <div ref={frame} className="group/image relative w-fit max-w-full">
      <img
        src={src}
        alt={alt}
        style={{ width: preview ?? width ?? undefined }}
        className="block h-auto max-w-full rounded-md object-contain"
      />
      {onResize && (
        <button
          type="button"
          aria-label={t("note.blocks.resizeImage")}
          title={t("note.blocks.resizeImageHint")}
          className="absolute top-1/2 -right-2 flex h-12 w-6 -translate-y-1/2 touch-none cursor-ew-resize items-center justify-center rounded-sm opacity-0 transition-opacity group-hover/image:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
          style={{ opacity: selected || preview !== undefined ? 1 : undefined }}
          onPointerDown={(event) => {
            if (event.button !== 0 || !event.isPrimary) return
            event.preventDefault()
            event.currentTarget.setPointerCapture(event.pointerId)
            drag.current = {
              start: event.clientX,
              width: frame.current!.offsetWidth,
            }
          }}
          onPointerMove={(event) => {
            if (
              !drag.current ||
              !event.currentTarget.hasPointerCapture(event.pointerId)
            )
              return
            setPreview(
              constrain(
                drag.current.width + event.clientX - drag.current.start,
              ),
            )
          }}
          onPointerUp={(event) => {
            if (
              !drag.current ||
              !event.currentTarget.hasPointerCapture(event.pointerId)
            )
              return
            const delta = event.clientX - drag.current.start
            if (delta) onResize(constrain(drag.current.width + delta))
          }}
          onLostPointerCapture={() => {
            drag.current = null
            setPreview(undefined)
          }}
          onDoubleClick={() => onResize(null)}
          onKeyDown={(event) => {
            const current = frame.current!.offsetWidth
            if (event.key === "ArrowLeft") onResize(constrain(current - 12))
            else if (event.key === "ArrowRight")
              onResize(constrain(current + 12))
            else if (event.key === "Enter") onResize(null)
            else return
            event.preventDefault()
            event.stopPropagation()
          }}
        >
          <span className="h-8 w-1.5 rounded-full border border-white/90 bg-black/60 shadow-sm" />
        </button>
      )}
    </div>
  )
}
