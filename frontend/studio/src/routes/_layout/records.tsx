import { createFileRoute } from "@tanstack/react-router"
import { FileText } from "lucide-react"
import { useTranslation } from "react-i18next"

export const Route = createFileRoute("/_layout/records")({
  component: Records,
})

function Records() {
  const { t } = useTranslation()
  return (
    <div className="grid w-full md:grid-cols-[clamp(15rem,24vw,25rem)_minmax(0,1fr)]">
      <title>{`${t("nav.records")} · ${t("brand.name")}`}</title>
      <section aria-label={t("records.list")} className="p-5 md:border-r">
        <h1 className="mb-5 text-xl font-semibold">{t("nav.records")}</h1>
        <p className="text-sm text-muted-foreground">
          {t("records.unavailable")}
        </p>
      </section>
      <section
        aria-label={t("records.body")}
        className="hidden flex-col items-center justify-center gap-3 text-muted-foreground md:flex"
      >
        <FileText aria-hidden className="size-6" strokeWidth={1.5} />
        <p className="text-sm">{t("records.placeholder")}</p>
      </section>
    </div>
  )
}
