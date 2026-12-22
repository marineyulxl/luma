import { type MouseEvent, type PointerEvent, useRef, useState } from "react"
import type { Page } from "./library"

type Position = { x: number; y: number }
type Gesture = Position & { pointer: number; started: boolean }

export function usePageDrag(
  canMove: (id: string, parent: string) => boolean,
  move: (item: Page, parent: string) => void,
) {
  const gesture = useRef<Gesture | null>(null)
  const suppressClick = useRef(false)
  const [ghost, setGhost] = useState<
    (Position & { page: Page; target?: string }) | null
  >(null)
  function target(e: PointerEvent, id: string) {
    const parent = document
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest<HTMLElement>("[data-drop]")?.dataset.drop
    return parent !== undefined && canMove(id, parent) ? parent : undefined
  }
  function draggable(page: Page) {
    return {
      "data-draggable": true,
      onPointerDown(e: PointerEvent<HTMLButtonElement>) {
        suppressClick.current = false
        if (e.button !== 0 || e.pointerType === "touch" || !e.isPrimary) return
        gesture.current = {
          pointer: e.pointerId,
          x: e.clientX,
          y: e.clientY,
          started: false,
        }
        e.currentTarget.setPointerCapture(e.pointerId)
      },
      onPointerMove(e: PointerEvent) {
        const g = gesture.current
        if (!g || g.pointer !== e.pointerId) return
        if (!g.started && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 6)
          return
        g.started = true
        setGhost({
          page,
          x: e.clientX,
          y: e.clientY,
          target: target(e, page.id),
        })
      },
      onPointerUp(e: PointerEvent) {
        const g = gesture.current
        if (!g || g.pointer !== e.pointerId) return
        gesture.current = null
        if (!g.started) return
        suppressClick.current = true
        setGhost(null)
        const parent = target(e, page.id)
        if (parent !== undefined) move(page, parent)
      },
      onLostPointerCapture() {
        gesture.current = null
        setGhost(null)
      },
      onClickCapture(e: MouseEvent) {
        if (suppressClick.current && e.detail > 0) e.stopPropagation()
        suppressClick.current = false
      },
    }
  }
  function dropProps(id: string) {
    return { "data-drop": id, "data-over": ghost?.target === id }
  }
  return { draggable, dropProps, ghost }
}
