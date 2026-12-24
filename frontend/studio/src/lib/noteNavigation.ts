import { z } from "zod"

export const noteOriginSchema = z.object({
  space: z.uuid().optional().catch(undefined),
  category: z.uuid().optional().catch(undefined),
  from: z.literal("records").optional().catch(undefined),
  unassigned: z.boolean().optional().catch(undefined),
})

export const noteSearchSchema = noteOriginSchema.extend({
  parent: z.uuid().optional().catch(undefined),
  note: z.uuid().optional().catch(undefined),
  draft: z.uuid().optional().catch(undefined),
  resume: z.boolean().optional().catch(undefined),
})

export type NoteSearch = z.infer<typeof noteSearchSchema>

type NoteOrigin = z.infer<typeof noteOriginSchema>

// Carry the navigation context, never the draft or the previous note ID.
export function noteOrigin({
  space,
  category,
  from,
  unassigned,
}: NoteOrigin): NoteOrigin {
  if (space) return { space, category }
  if (from === "records" || unassigned) return { from: "records", unassigned }
  return {}
}

export function recordsView(
  path: string,
  search: NoteOrigin & { note?: string },
  activeSpace?: string | null,
): "all" | "unassigned" | undefined {
  if (search.space) return
  const readingRecord =
    path === "/" && search.note && noteOrigin(search).from === "records"
  if (path !== "/records" && !readingRecord) return
  return search.unassigned && !activeSpace ? "unassigned" : "all"
}
