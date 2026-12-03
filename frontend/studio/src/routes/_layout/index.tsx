import { createFileRoute, Link } from "@tanstack/react-router"
import { ArrowRight } from "lucide-react"
import { useTranslation } from "react-i18next"

export const Route = createFileRoute("/_layout/")({
  component: Home,
})

function Home() {
  const { t } = useTranslation()
  return (
    <section className="mx-auto max-w-3xl py-6">
      <title>{`${t("nav.home")} · ${t("brand.name")}`}</title>
      <h1 className="text-2xl font-semibold">{t("home.today")}</h1>
      <div className="mt-10 flex items-center justify-between border-b pb-3">
        <h2 className="font-medium">{t("home.recent")}</h2>
        <Link
          to="/records"
          className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          {t("nav.records")}
          <ArrowRight className="size-4" />
        </Link>
      </div>
    </section>
  )
}
