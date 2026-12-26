import type { NoteNode } from "@/client"
import {
  type buildOutline,
  type Location,
  locationKey,
  unassigned,
} from "./outline"
import { useTreeDrag } from "./useTreeDrag"

export function useNoteDrag(
  tree: ReturnType<typeof buildOutline>,
  move: (note: NoteNode, to: Location) => void,
) {
  const { draggable, ghost } = useTreeDrag<NoteNode, Location>(
    (note, element) => {
      const key =
        element.closest<HTMLElement>("[data-note-target]")?.dataset.noteTarget
      if (key === undefined) return
      const loc = key === "" ? unassigned : tree.nodes.get(key)?.location
      if (loc && !tree.trail(loc).some((node) => node.note?.id === note.id))
        return loc
    },
    move,
  )
  function dropProps(loc: Location) {
    const key = locationKey(loc)
    return {
      "data-note-target": key,
      "data-note-over": !!ghost?.target && locationKey(ghost.target) === key,
    }
  }
  return { draggable, dropProps, ghost }
}
