import { type ComponentProps, lazy, Suspense } from "react"
import { useTranslation } from "react-i18next"
import { Button } from "@/components/ui/button"

const NoteEditor = lazy(() => import("./NoteEditor"))

export function LazyNoteEditor(props: ComponentProps<typeof NoteEditor>) {
  const { t } = useTranslation()
  return (
    <Suspense
      fallback={
        <p role="status" className="list-message">
          {t("note.loading")}
        </p>
      }
    >
      <NoteEditor {...props} />
    </Suspense>
  )
}

export function NoteLoadError() {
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
