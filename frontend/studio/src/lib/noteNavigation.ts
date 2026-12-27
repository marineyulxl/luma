import { useLocation, useParams, useSearch } from "@tanstack/react-router"
import { useMemo } from "react"
import { z } from "zod"

export const noteOriginSchema = z.object({
  folder: z.uuid().optional().catch(undefined),
  from: z.literal("records").optional().catch(undefined),
  unassigned: z.boolean().optional().catch(undefined),
})

export const draftSearchSchema = noteOriginSchema.extend({
  parent: z.uuid().optional().catch(undefined),
  draft: z.uuid().optional().catch(undefined),
})

export type EditorContext = z.infer<typeof draftSearchSchema>

type NoteOrigin = z.infer<typeof noteOriginSchema>

declare module "@tanstack/react-router" {
  interface HistoryState {
    noteOrigin?: NoteOrigin
    resumeNote?: boolean
    resumeFolder?: boolean
    createdNote?: string
  }
}

export function noteLink(
  noteId: string,
  origin: NoteOrigin = {},
  resume = false,
) {
  return {
    to: "/n/$noteId" as const,
    params: { noteId },
    state: { noteOrigin: noteOrigin(origin), resumeNote: resume },
  }
}

export function useNoteLocation(): EditorContext & { noteId?: string } {
  const { noteId } = useParams({ strict: false })
  const search = useSearch({ strict: false })
  const origin = useLocation({
    select: (location) => location.state.noteOrigin,
  })
  return useMemo(
    () => (noteId ? { ...origin, noteId } : { ...search, noteId: undefined }),
    [noteId, search, origin],
  )
}

// Carry the navigation context, never the draft or the previous note ID.
export function noteOrigin({
  folder,
  from,
  unassigned,
}: NoteOrigin): NoteOrigin {
  if (folder) return { folder }
  if (from === "records" || unassigned) return { from: "records", unassigned }
  return {}
}

export function recordsView(
  path: string,
  search: NoteOrigin & { noteId?: string },
  activeFolder?: string | null,
): "all" | "unassigned" | undefined {
  if (search.folder) return
  const readingRecord = search.noteId && noteOrigin(search).from === "records"
  if (path !== "/records" && !readingRecord) return
  return search.unassigned && !activeFolder ? "unassigned" : "all"
}
