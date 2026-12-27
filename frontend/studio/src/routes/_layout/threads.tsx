import { createFileRoute } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"

export const Route = createFileRoute("/_layout/threads")({ component: Threads })
function Threads() {
  const { t } = useTranslation()
  return (
    <section>
      <title>{`${t("nav.threads")} | ${t("brand.name")}`}</title>
      <h1 className="text-2xl font-semibold">{t("nav.threads")}</h1>
      <p className="mt-5 text-sm text-muted-foreground">
        {t("threads.unavailable")}
      </p>
    </section>
  )
}
