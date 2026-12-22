import type { NoteMove, NoteNode, NoteOutline, SpaceDetail } from "@/client"

export type Location = Omit<NoteMove, "expected_location_version">
export const unassigned: Location = {
  space_id: null,
  category_id: null,
  parent_note_id: null,
}
export function locationOf({
  space_id,
  category_id,
  parent_note_id,
}: Location): Location {
  return { space_id, category_id, parent_note_id }
}
export function locationKey(loc: Location) {
  if (loc.parent_note_id) return `n:${loc.parent_note_id}`
  if (loc.category_id) return `c:${loc.category_id}`
  return loc.space_id ? `s:${loc.space_id}` : ""
}
export function below(note: NoteNode): Location {
  return { ...locationOf(note), parent_note_id: note.id }
}
export const outlineKey = (ownerId: string) =>
  ["directory", ownerId, "outline"] as const
export type Destination = {
  key: string
  name: string
  location: Location
  parent: string
  note?: NoteNode
  space?: SpaceDetail
}

export function buildOutline(
  spaces: SpaceDetail[],
  data: NoteOutline | undefined,
  untitled: string,
) {
  const notes = new Map<string, NoteNode>()
  const nodes = new Map<string, Destination>()
  const groups = new Map<string, Destination[]>()
  let loose = 0
  function add(node: Destination) {
    nodes.set(node.key, node)
    const list = groups.get(node.parent) ?? []
    list.push(node)
    groups.set(node.parent, list)
  }
  for (const space of spaces) {
    const location = { ...unassigned, space_id: space.id }
    add({
      key: locationKey(location),
      name: space.name,
      location,
      parent: "",
      space,
    })
  }
  for (const category of data?.categories ?? []) {
    const location = {
      ...unassigned,
      space_id: category.space_id,
      category_id: category.id,
    }
    add({
      key: locationKey(location),
      name: category.name,
      location,
      parent: locationKey({ ...location, category_id: category.parent_id }),
    })
  }
  for (const note of data?.notes ?? []) {
    notes.set(note.id, note)
    if (!note.space_id) loose++
    const location = below(note)
    add({
      key: locationKey(location),
      name: note.title.trim() || untitled,
      location,
      parent: locationKey(note),
      note,
    })
  }
  function trail(loc: Location) {
    const path: Destination[] = []
    const visited = new Set<string>()
    let node = nodes.get(locationKey(loc))
    while (node && !visited.has(node.key)) {
      visited.add(node.key)
      path.push(node)
      node = nodes.get(node.parent)
    }
    return path.reverse()
  }
  function children(location: Location) {
    return groups.get(locationKey(location)) ?? []
  }
  return {
    notes,
    nodes,
    children,
    trail,
    loose,
    label: (loc: Location) =>
      trail(loc)
        .map((n) => n.name)
        .join(" / "),
  }
}
