import type { FolderDetail, NoteMove, NoteNode, NoteOutline } from "@/client"

export type Location = Omit<NoteMove, "expected_location_version">
export const unassigned: Location = {
  folder_id: null,
  parent_note_id: null,
}
export function locationOf({ folder_id, parent_note_id }: Location): Location {
  return { folder_id, parent_note_id }
}
export function locationKey(loc: Location) {
  if (loc.parent_note_id) return `n:${loc.parent_note_id}`
  return loc.folder_id ? `f:${loc.folder_id}` : ""
}
function below(note: NoteNode): Location {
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
  folder?: FolderDetail
}

export function buildOutline(
  folders: FolderDetail[],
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
  for (const folder of folders) {
    const location = { ...unassigned, folder_id: folder.id }
    add({
      key: locationKey(location),
      name: folder.name,
      location,
      parent: locationKey({ ...unassigned, folder_id: folder.parent_id }),
      folder,
    })
  }
  for (const note of data?.notes ?? []) {
    notes.set(note.id, note)
    if (!note.folder_id) loose++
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
    childFolders: (location: Location) =>
      children(location).flatMap((node) => (node.folder ? [node.folder] : [])),
    trail,
    loose,
    label: (loc: Location) =>
      trail(loc)
        .map((n) => n.name)
        .join(" / "),
  }
}
