import { useEffect } from "react"
import { useTranslation } from "react-i18next"
import useAuth from "@/hooks/useAuth"
import { rememberStudioPage } from "@/lib/lastStudioPage"

export default function RecordsPage() {
  const { t } = useTranslation()
  const { user } = useAuth()
  useEffect(() => {
    if (user) rememberStudioPage(user.id)
  }, [user])
  return <title>{`${t("nav.records")} | ${t("brand.name")}`}</title>
}
