import { useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { type ImageProps, NoteImageMenu } from "./NoteImageMenu"

export function ResizableNoteImage({
  width,
  selected,
  onResize,
  ...image
}: ImageProps & {
  width: number | null
  selected: boolean
  onResize?: (width: number | null) => void
}) {
  const { t } = useTranslation()
  const frame = useRef<HTMLSpanElement>(null)
  const drag = useRef<{ start: number; width: number } | null>(null)
  const [preview, setPreview] = useState<number>()

  function constrain(value: number) {
    const available = image.inline
      ? frame.current!.closest(".node-inlineImage")!.parentElement!
          .clientWidth - 8
      : frame.current!.parentElement!.clientWidth
    return Math.min(available, Math.max(24, Math.round(value)))
  }

  return (
    <NoteImageMenu {...image}>
      <span
        ref={frame}
        data-auto-width={
          width === null && preview === undefined ? "" : undefined
        }
        className={`group/image relative w-fit ${image.inline ? "mx-1 my-0.5 inline-block max-w-[calc(100%-8px)] align-middle" : "block max-w-full"}`}
      >
        <img
          src={image.src}
          alt={image.alt}
          style={{ width: preview ?? width ?? undefined }}
          className="block h-auto max-w-full rounded-md object-contain"
        />
        {onResize && (
          <button
            type="button"
            aria-label={t("note.blocks.resizeImage")}
            title={t("note.blocks.resizeImageHint")}
            className="absolute top-1/2 -right-2 flex h-12 w-6 -translate-y-1/2 touch-none cursor-ew-resize items-center justify-center rounded-sm opacity-0 transition-opacity group-hover/image:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
            style={{
              opacity: selected || preview !== undefined ? 1 : undefined,
            }}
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
      </span>
    </NoteImageMenu>
  )
}
