import { useTranslation } from "react-i18next"

export function LastEditedTime({
  updatedAt,
  className,
}: {
  updatedAt: string
  className: string
}) {
  const { t, i18n } = useTranslation()
  const date = new Intl.DateTimeFormat(i18n.resolvedLanguage, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(updatedAt))
  return (
    <time dateTime={updatedAt} title={date} className={className}>
      {t("folders.lastEdited", { date })}
    </time>
  )
}
