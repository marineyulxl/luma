import { useQuery } from "@tanstack/react-query"
import {
  createFileRoute,
  Navigate,
  notFound,
  useLocation,
} from "@tanstack/react-router"
import { isAxiosError } from "axios"
import { useTranslation } from "react-i18next"
import { z } from "zod"
import { ContentService } from "@/client"
import {
  LazyNoteEditor,
  NoteLoadError,
} from "@/components/editor/LazyNoteEditor"
import { usePlacement } from "@/components/placement/PlacementProvider"

export const Route = createFileRoute("/_layout/n/$noteId")({
  component: SavedNote,
  errorComponent: NoteLoadError,
  beforeLoad: ({ params }) => {
    if (!z.uuid().safeParse(params.noteId).success) throw notFound()
  },
})

function SavedNote() {
  const { t } = useTranslation()
  const { ownerId } = usePlacement()
  const { noteId } = Route.useParams()
  const { noteOrigin, resumeNote } = useLocation({
    select: (location) => location.state,
  })
  // Start the detail request while Suspense loads the editor.
  const saved = useQuery({
    queryKey: ["note", ownerId, noteId],
    retry: (failures, error) => !isNoteUnavailable(error) && failures < 3,
    queryFn: async () =>
      (await ContentService.read({ path: { content_id: noteId } })).data,
  })
  if (saved.isError && !saved.data) {
    if (resumeNote && isNoteUnavailable(saved.error)) {
      return <Navigate replace to="/records" />
    }
    return <p role="alert">{t("note.loadFailed")}</p>
  }
  return (
    <LazyNoteEditor
      ownerId={ownerId}
      noteId={noteId}
      search={noteOrigin ?? {}}
      saved={saved.data}
    />
  )
}

function isNoteUnavailable(error: unknown) {
  const status = isAxiosError(error) ? error.response?.status : undefined
  return status === 403 || status === 404
}
