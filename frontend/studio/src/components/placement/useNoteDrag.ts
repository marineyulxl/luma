import { type MouseEvent, type PointerEvent, useRef, useState } from "react"
import type { NoteNode } from "@/client"
import {
  type buildOutline,
  type Location,
  locationKey,
  unassigned,
} from "./outline"

export function useNoteDrag(
  tree: ReturnType<typeof buildOutline>,
  move: (note: NoteNode, to: Location) => void,
) {
  const gesture = useRef<{
    pointer: number
    x: number
    y: number
    started: boolean
  } | null>(null)
  const suppressClick = useRef(false)
  const [ghost, setGhost] = useState<{
    note: NoteNode
    x: number
    y: number
    target?: Location
  }>()
  function target(e: PointerEvent, id: string) {
    const key = document
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest<HTMLElement>("[data-note-target]")?.dataset.noteTarget
    if (key === undefined) return
    const loc = key === "" ? unassigned : tree.nodes.get(key)?.location
    if (loc && !tree.trail(loc).some((node) => node.note?.id === id)) return loc
  }
  function draggable(note: NoteNode) {
    return {
      "data-note-drag": true,
      draggable: false,
      onPointerDown(e: PointerEvent<HTMLAnchorElement>) {
        suppressClick.current = false
        if (
          e.button !== 0 ||
          e.pointerType === "touch" ||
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
        if (!g.started && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 6)
          return
        g.started = true
        setGhost({
          note,
          x: e.clientX,
          y: e.clientY,
          target: target(e, note.id),
        })
      },
      onPointerUp(e: PointerEvent) {
        const g = gesture.current
        if (!g || g.pointer !== e.pointerId) return
        gesture.current = null
        if (!g.started) return
        suppressClick.current = true
        setGhost(undefined)
        const loc = target(e, note.id)
        if (loc) move(note, loc)
      },
      onLostPointerCapture() {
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
  function dropProps(loc: Location) {
    const key = locationKey(loc)
    return {
      "data-note-target": key,
      "data-note-over": !!ghost?.target && locationKey(ghost.target) === key,
    }
  }
  return { draggable, dropProps, ghost }
}
