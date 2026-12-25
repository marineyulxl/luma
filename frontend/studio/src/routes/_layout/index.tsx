import { skipToken, useQuery } from "@tanstack/react-query"
import { createFileRoute, Navigate } from "@tanstack/react-router"
import { isAxiosError } from "axios"
import { lazy, Suspense, useState } from "react"
import { useTranslation } from "react-i18next"
import { ContentService } from "@/client"
import { Button } from "@/components/ui/button"
import useAuth from "@/hooks/useAuth"
import { readLastStudioPage, type SavedNotePage } from "@/lib/lastStudioPage"
import {
  type NoteSearch,
  noteOrigin,
  noteSearchSchema,
} from "@/lib/noteNavigation"

const NoteEditor = lazy(() => import("@/components/editor/NoteEditor"))

export const Route = createFileRoute("/_layout/")({
  validateSearch: (search) => noteSearchSchema.parse(search),
  component: NewNote,
  errorComponent: NoteLoadError,
})

function ResumeNote(page: SavedNotePage) {
  return (
    <Navigate
      replace
      to="/"
      search={{ note: page.note, ...noteOrigin(page), resume: true }}
    />
  )
}

function NewNote() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const search = Route.useSearch()
  if (!user) return <p role="status">{t("note.loading")}</p>
  if (!search.note && !search.space && !search.draft) {
    const last = readLastStudioPage(user.id)
    if (last && "note" in last) {
      return <ResumeNote {...last} />
    }
    return (
      <Navigate
        replace
        to="/records"
        search={last && { ...last, resume: true }}
      />
    )
  }

  return (
    <OpenNote
      ownerId={user.id}
      search={search}
      key={`${user.id}:${search.note ?? search.draft ?? "new"}:${search.space}:${search.category}`}
    />
  )
}

function OpenNote({
  ownerId,
  search,
}: {
  ownerId: string
  search: NoteSearch
}) {
  const { t } = useTranslation()
  const { note, draft, resume } = search
  // Resolve a reloaded draft before mounting an editor and its navigation blocker.
  const [reopened] = useState(() => {
    if (note || !draft) return
    const last = readLastStudioPage(ownerId)
    if (last && "note" in last && last.draft === draft) return last
  })
  // Start the detail request while Suspense loads the editor.
  const saved = useQuery({
    queryKey: ["note", ownerId, note],
    retry: (failures, error) => !isNoteUnavailable(error) && failures < 3,
    queryFn: note
      ? async () =>
          (await ContentService.read({ path: { content_id: note } })).data
      : skipToken,
  })

  if (reopened) return <ResumeNote {...reopened} />
  if (saved.isError && !saved.data) {
    if (resume && isNoteUnavailable(saved.error)) {
      return <Navigate replace to="/records" />
    }
    return <p role="alert">{t("note.loadFailed")}</p>
  }

  return (
    <Suspense
      fallback={
        <p role="status" className="list-message">
          {t("note.loading")}
        </p>
      }
    >
      <NoteEditor ownerId={ownerId} search={search} saved={saved.data} />
    </Suspense>
  )
}

function isNoteUnavailable(error: unknown) {
  const status = isAxiosError(error) ? error.response?.status : undefined
  return status === 403 || status === 404
}

function NoteLoadError() {
  const { t } = useTranslation()
  return (
    <div role="alert" className="list-message">
      {t("note.loadFailed")}{" "}
      <Button variant="ghost" onClick={() => window.location.reload()}>
        {t("note.retry")}
      </Button>
    </div>
  )
}
