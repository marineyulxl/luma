import { createFileRoute } from "@tanstack/react-router"
import { useEffect } from "react"
import { useTranslation } from "react-i18next"
import { z } from "zod"
import useAuth from "@/hooks/useAuth"
import { rememberStudioPage } from "@/lib/lastStudioPage"

export const Route = createFileRoute("/_layout/records")({
  component: Records,
  validateSearch: (search) =>
    z
      .object({ unassigned: z.boolean().optional().catch(undefined) })
      .parse(search),
})

function Records() {
  const { t } = useTranslation()
  const { user } = useAuth()
  useEffect(() => {
    if (user) rememberStudioPage(user.id)
  }, [user])
  return <title>{`${t("nav.records")} | ${t("brand.name")}`}</title>
}
