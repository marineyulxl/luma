import { Link, useParams, useRouterState } from "@tanstack/react-router"
import { ChevronRight } from "lucide-react"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { LastEditedTime } from "@/components/Common/LastEditedTime"
import { usePlacement } from "@/components/placement/PlacementProvider"
import { noteLink } from "@/lib/noteNavigation"
import { DirectoryIcon } from "./DirectoryIcon"

export function DirectoryBreadcrumbs({
  fallback,
  note,
}: {
  fallback: ReactNode
  note?: {
    folderId?: string | null
    parents?: { id: string; title: string }[]
    title: string
  }
}) {
  const { t } = useTranslation()
  const { tree, ownerId } = usePlacement()
  const { folderId } = useParams({ strict: false })
  const { state } = useRouterState({ select: (s) => s.location })
  const folder = note ? note.folderId : folderId
  const crumbs = tree
    .trail({ folder_id: folder ?? null, parent_note_id: null })
    .flatMap((node) => (node.folder ? [node.folder] : []))
  const current = crumbs[crumbs.length - 1]
  if (!current && !note?.parents?.length) return fallback
  return (
    <>
      <nav
        aria-label={t("folders.breadcrumbs")}
        className="flex min-w-0 items-center overflow-x-auto text-sm"
      >
        {crumbs.map((crumb, index) => (
          <div key={crumb.id} className="flex min-w-0 shrink-0 items-center">
            {index > 0 && (
              <ChevronRight
                aria-hidden
                className="mx-1 size-3 text-muted-foreground"
              />
            )}
            <Link
              to="/f/$folderId"
              params={{ folderId: crumb.id }}
              aria-current={
                !note && crumb.id === current?.id ? "page" : undefined
              }
              className="flex max-w-40 items-center gap-1.5 rounded px-1.5 py-1 hover:bg-accent"
            >
              <DirectoryIcon icon={crumb.icon} ownerId={ownerId} />
              <span className="truncate">{crumb.name}</span>
            </Link>
          </div>
        ))}
        {note?.parents?.map((parent, i) => (
          <div key={parent.id} className="flex shrink-0 items-center">
            {(i > 0 || crumbs.length > 0) && (
              <ChevronRight
                aria-hidden
                className="mx-1 size-3 text-muted-foreground"
              />
            )}
            <Link
              {...noteLink(parent.id, state.noteOrigin)}
              className="max-w-40 truncate rounded px-1.5 py-1 hover:bg-accent"
            >
              {parent.title || t("note.untitled")}
            </Link>
          </div>
        ))}
        {note && (
          <>
            <ChevronRight
              aria-hidden
              className="mx-1 size-3 shrink-0 text-muted-foreground"
            />
            <span
              aria-current="page"
              className="max-w-[12rem] shrink-0 truncate px-1.5 py-1"
            >
              {note.title}
            </span>
          </>
        )}
      </nav>
      {!note && current && (
        <LastEditedTime
          updatedAt={current.updated_at}
          className="ms-auto hidden shrink-0 text-xs text-muted-foreground lg:inline"
        />
      )}
    </>
  )
}
