import { createFileRoute } from "@tanstack/react-router"
import { useState } from "react"
import { useTranslation } from "react-i18next"

export const Route = createFileRoute("/_layout/")({ component: NewNote })

function NewNote() {
  const { t } = useTranslation()
  const [title, setTitle] = useState("")
  const [body, setBody] = useState("")
  return (
    <section className="mx-auto flex w-full max-w-3xl flex-col gap-5 py-6">
      <title>{`${title.trim() || t("note.untitled")} | ${t("brand.name")}`}</title>
      <input
        aria-label={t("note.title")}
        placeholder={t("note.title")}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        className="w-full rounded-md px-2 py-1 text-3xl font-semibold outline-offset-2"
      />
      <textarea
        aria-label={t("note.body")}
        placeholder={t("note.body")}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        className="min-h-72 w-full resize-y rounded-md px-2 py-1 text-base leading-7 outline-offset-2"
      />
      {(title.trim() || body.trim()) && (
        <p role="status" className="text-sm text-muted-foreground">
          {t("note.unsaved")}
        </p>
      )}
    </section>
  )
}
