import { useQuery } from "@tanstack/react-query"
import { Link, useRouterState } from "@tanstack/react-router"
import { ChevronRight } from "lucide-react"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { type CategoryDetail, OrganizationService } from "@/client"
import { LastEditedTime } from "@/components/Common/LastEditedTime"
import useAuth from "@/hooks/useAuth"
import { noteOrigin } from "@/lib/noteNavigation"
import { DirectoryIcon } from "./DirectoryIcon"
import { directoryKeys, listCategories } from "./directoryApi"

export function DirectoryBreadcrumbs({
  fallback,
  note,
}: {
  fallback: ReactNode
  note?: {
    spaceId?: string | null
    categoryId?: string | null
    parents?: { id: string; title: string }[]
    title: string
  }
}) {
  const { t } = useTranslation()
  const { user } = useAuth()
  const { pathname, search } = useRouterState({
    select: (state) => state.location,
  })
  const spaceId = note
    ? (note.spaceId ?? "")
    : pathname === "/records" && typeof search.space === "string"
      ? search.space
      : ""
  const categoryId = note
    ? (note.categoryId ?? undefined)
    : typeof search.category === "string"
      ? search.category
      : undefined
  const ownerId = user?.id ?? ""
  const space = useQuery({
    queryKey: directoryKeys.spaceDetail(ownerId, spaceId),
    enabled: Boolean(ownerId && spaceId),
    queryFn: async ({ signal }) =>
      (
        await OrganizationService.spacesDetail({
          path: { space_id: spaceId },
          signal,
        })
      ).data,
  })
  const categories = useQuery({
    queryKey: directoryKeys.categories(ownerId, spaceId),
    enabled: Boolean(ownerId && spaceId && categoryId),
    queryFn: ({ signal }) => listCategories(spaceId, signal),
  })
  if (
    (spaceId && !space.data) ||
    (!spaceId && !note?.parents?.length) ||
    (categoryId && !categories.data)
  )
    return fallback

  const trail: CategoryDetail[] = []
  const seen = new Set<string>()
  const byId = new Map(categories.data?.map((node) => [node.id, node]))
  let node = categoryId ? byId.get(categoryId) : undefined
  while (node && !seen.has(node.id)) {
    seen.add(node.id)
    trail.push(node)
    node = node.parent_id ? byId.get(node.parent_id) : undefined
  }
  if (categoryId && !trail.length) return fallback
  const current = trail[0] ?? space.data
  const crumbs = space.data ? [space.data, ...trail.reverse()] : []
  return (
    <>
      <nav
        aria-label={t("spaces.breadcrumbs")}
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
              to="/records"
              search={{
                space: spaceId,
                category: index ? crumb.id : undefined,
              }}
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
              to="/"
              search={(previous) => ({
                note: parent.id,
                ...noteOrigin(previous),
              })}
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
