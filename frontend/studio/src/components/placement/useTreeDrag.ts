import {
  type MouseEvent,
  type PointerEvent,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react"

type Point = { x: number; y: number }

export function useTreeDrag<Item, Target>(
  resolve: (item: Item, element: Element, y: number) => Target | undefined,
  drop: (item: Item, target: Target) => void,
) {
  const gesture = useRef<
    (Point & { pointer: number; started: boolean }) | null
  >(null)
  const suppressClick = useRef(false)
  const [ghost, setGhost] = useState<Point & { item: Item; target?: Target }>()
  function hit(item: Item, x: number, y: number) {
    const element = document.elementFromPoint(x, y)
    return element ? resolve(item, element, y) : undefined
  }

  const dragging = !!ghost
  useEffect(() => {
    if (!dragging) return
    function cancel() {
      gesture.current = null
      setGhost(undefined)
    }
    function cancelOnEscape(event: KeyboardEvent) {
      if (event.key !== "Escape") return
      event.preventDefault()
      event.stopPropagation()
      cancel()
    }
    window.addEventListener("keydown", cancelOnEscape, true)
    window.addEventListener("blur", cancel)
    return () => {
      window.removeEventListener("keydown", cancelOnEscape, true)
      window.removeEventListener("blur", cancel)
    }
  }, [dragging])

  const resolveAfterScroll = useEffectEvent(hit)
  // Keep the insertion marker under the pointer while scrolling long trees.
  useEffect(() => {
    if (!ghost) return
    const { x, y, item } = ghost
    const pane = document
      .elementFromPoint(x, y)
      ?.closest<HTMLElement>('[data-sidebar="content"]')
    if (!pane) return
    const { top, bottom } = pane.getBoundingClientRect()
    const step = y < top + 32 ? -6 : y > bottom - 32 ? 6 : 0
    if (!step) return
    const frame = requestAnimationFrame(() => {
      const before = pane.scrollTop
      pane.scrollTop += step
      if (gesture.current?.started && before !== pane.scrollTop)
        setGhost({ item, x, y, target: resolveAfterScroll(item, x, y) })
    })
    return () => cancelAnimationFrame(frame)
  }, [ghost])

  function draggable(item: Item) {
    return {
      "data-tree-drag": true,
      draggable: false,
      onPointerDown(e: PointerEvent<HTMLAnchorElement>) {
        suppressClick.current = false
        if (
          e.button !== 0 ||
          (e.pointerType === "touch" &&
            !(e.target as Element).closest(".directory-grip")) ||
          !e.isPrimary ||
          e.metaKey ||
          e.ctrlKey
        )
          return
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
        const { clientX: x, clientY: y } = e
        if (!g.started && Math.hypot(x - g.x, y - g.y) < 6) return
        g.started = true
        suppressClick.current = true
        setGhost({ item, x, y, target: hit(item, x, y) })
      },
      onPointerUp(e: PointerEvent) {
        const g = gesture.current
        if (!g || g.pointer !== e.pointerId) return
        gesture.current = null
        if (!g.started) return
        setGhost(undefined)
        const target = hit(item, e.clientX, e.clientY)
        if (target) drop(item, target)
      },
      onLostPointerCapture(e: PointerEvent) {
        if (gesture.current?.pointer !== e.pointerId) return
        gesture.current = null
        setGhost(undefined)
      },
      onClickCapture(e: MouseEvent) {
        if (suppressClick.current && e.detail > 0) {
          e.preventDefault()
          e.stopPropagation()
        }
        suppressClick.current = false
      },
    }
  }
  return { draggable, ghost }
}
