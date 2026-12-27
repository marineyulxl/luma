import { createFileRoute, Navigate, useLocation } from "@tanstack/react-router"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import {
  LazyNoteEditor,
  NoteLoadError,
} from "@/components/editor/LazyNoteEditor"
import useAuth from "@/hooks/useAuth"
import { readLastStudioPage } from "@/lib/lastStudioPage"
import { draftSearchSchema, noteLink } from "@/lib/noteNavigation"

export const Route = createFileRoute("/_layout/")({
  component: NewNote,
  errorComponent: NoteLoadError,
  validateSearch: (search) => draftSearchSchema.parse(search),
})

function NewNote() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const search = Route.useSearch()
  if (!user) return <p role="status">{t("note.loading")}</p>
  if (!search.draft) {
    const last = readLastStudioPage(user.id)
    if (last && "note" in last) {
      return <Navigate replace {...noteLink(last.note, last, true)} />
    }
    return last ? (
      <Navigate
        replace
        to="/f/$folderId"
        params={{ folderId: last.folder }}
        state={{ resumeFolder: true }}
      />
    ) : (
      <Navigate replace to="/records" />
    )
  }

  return <Draft ownerId={user.id} key={search.draft} />
}

function Draft({ ownerId }: { ownerId: string }) {
  const search = Route.useSearch()
  const createdNote = useLocation({
    select: (location) => location.state.createdNote,
  })
  // Only resolve a previously saved draft at mount. A live save keeps its editor.
  const [reopened] = useState(() => {
    if (createdNote) return createdNote
    if (!search.draft) return
    const last = readLastStudioPage(ownerId)
    if (last && "note" in last && last.draft === search.draft) return last.note
  })
  if (reopened)
    return <Navigate replace {...noteLink(reopened, search, true)} />
  return <LazyNoteEditor ownerId={ownerId} search={search} />
}
