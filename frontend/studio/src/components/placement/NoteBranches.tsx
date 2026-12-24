import { Link, useNavigate } from "@tanstack/react-router"
import { ChevronRight, FileText, Plus } from "lucide-react"
import { useTranslation } from "react-i18next"
import type { NoteNode } from "@/client"
import { Button } from "@/components/ui/button"
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar"
import { noteOrigin } from "@/lib/noteNavigation"
import { below, type Location } from "./outline"
import { usePlacement } from "./PlacementProvider"

export function directoryRowProps(depth: number) {
  return {
    className:
      "directory-row group/directory-row -mx-1 flex items-center rounded-lg",
    style: { paddingInlineStart: `min(${Math.min(depth, 5) * 14}px, 30%)` },
  }
}

export function NewChild({
  name,
  location,
  className,
}: {
  name: string
  location: Location
  className?: string
}) {
  const navigate = useNavigate()
  const { isMobile, setOpenMobile } = useSidebar()
  const { t } = useTranslation()
  const label = t("placement.newChild", { name })
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      className={className}
      title={label}
      aria-label={label}
      onClick={() => {
        if (isMobile) setOpenMobile(false)
        void navigate({
          to: "/",
          search: {
            draft: crypto.randomUUID(),
            space: location.space_id ?? undefined,
            category: location.category_id ?? undefined,
            parent: location.parent_note_id ?? undefined,
          },
        })
      }}
    >
      <Plus />
    </Button>
  )
}

export function NoteBranches({
  location,
  depth,
}: {
  location: Location
  depth: number
}) {
  const { tree, expanded, setExpanded, drag, setTarget, activeId, records } =
    usePlacement()
  const { isMobile, setOpenMobile } = useSidebar()
  const { t } = useTranslation()
  const children = tree.children(location).filter((node) => node.note)
  if (!children.length) return null
  return (
    <SidebarMenu>
      {children.map(({ note, name, location: to }) => {
        if (!note) return null
        const open = expanded.has(note.id)
        return (
          <SidebarMenuItem key={note.id}>
            <div {...drag.dropProps(to)} {...directoryRowProps(depth)}>
              {tree.children(to).length ? (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="size-8 shrink-0 md:pointer-fine:w-6"
                  aria-expanded={open}
                  aria-label={name}
                  onClick={() =>
                    setExpanded((prev) => {
                      const next = new Set(prev)
                      if (!next.delete(note.id)) next.add(note.id)
                      return next
                    })
                  }
                >
                  <ChevronRight
                    className={open ? "size-3 rotate-90" : "size-3"}
                  />
                </Button>
              ) : (
                <span className="size-8 shrink-0 md:pointer-fine:w-6" />
              )}
              <SidebarMenuButton
                asChild
                isActive={!records && activeId === note.id}
                className="h-10 min-w-0 flex-1 gap-1.5 md:h-8"
              >
                <Link
                  to="/"
                  search={{
                    note: note.id,
                    space: note.space_id ?? undefined,
                    category: note.category_id ?? undefined,
                  }}
                  aria-label={t("placement.openNote", { name })}
                  title={name}
                  {...drag.draggable(note)}
                  onContextMenu={(e) => {
                    e.preventDefault()
                    setTarget(note)
                  }}
                  onClick={() => {
                    if (isMobile) setOpenMobile(false)
                  }}
                >
                  <FileText />
                  <span className="truncate">{name}</span>
                </Link>
              </SidebarMenuButton>
              <NewChild
                name={name}
                location={to}
                className="size-10 shrink-0 md:size-7 md:pointer-fine:opacity-0 md:pointer-fine:group-hover/directory-row:opacity-100 md:pointer-fine:group-focus-within/directory-row:opacity-100"
              />
            </div>
            {open && <NoteBranches location={to} depth={depth + 1} />}
          </SidebarMenuItem>
        )
      })}
    </SidebarMenu>
  )
}

export function Subnotes({ note }: { note: NoteNode }) {
  const { tree } = usePlacement()
  const { t } = useTranslation()
  const location = below(note)
  const children = tree.children(location)
  if (!note.space_id && !children.length) return null
  return (
    <section
      className="mx-2 mt-6 border-t py-3"
      aria-label={t("placement.children")}
    >
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        {t("placement.children")}
        {note.space_id && (
          <NewChild
            name={note.title || t("note.untitled")}
            location={location}
          />
        )}
      </div>
      {children.map(
        ({ note: child, name }) =>
          child && (
            <Link
              key={child.id}
              to="/"
              search={(previous) => ({
                note: child.id,
                ...noteOrigin(previous),
              })}
              className="flex items-center gap-2 rounded-md px-2 py-2 text-sm hover:bg-accent"
            >
              <FileText className="size-4" />
              <span className="truncate">{name}</span>
            </Link>
          ),
      )}
    </section>
  )
}
