import { useRef } from "react"

export function PaneDivider({
  label,
  value,
  min,
  max,
  onChange,
  reset,
}: {
  label: string
  value: number
  min: number
  max: number
  onChange: (width: number) => void
  reset: () => void
}) {
  const drag = useRef<{ start: number; width: number } | null>(null)
  const resize = (width: number) =>
    onChange(Math.round(Math.max(min, Math.min(max, width))))
  return (
    // biome-ignore lint/a11y/useSemanticElements: A keyboard-resizable splitter supports focus and a numeric value.
    <div
      className="pane-divider"
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      tabIndex={0}
      onDoubleClick={reset}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = { start: e.clientX, width: value }
      }}
      onPointerMove={(e) => {
        if (drag.current && e.currentTarget.hasPointerCapture(e.pointerId)) {
          resize(drag.current.width + e.clientX - drag.current.start)
        }
      }}
      onLostPointerCapture={() => {
        drag.current = null
      }}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") resize(value - 12)
        else if (e.key === "ArrowRight") resize(value + 12)
        else if (e.key === "Home") resize(min)
        else if (e.key === "End") resize(max)
        else if (e.key === "Enter") reset()
        else return
        e.preventDefault()
      }}
    />
  )
}
