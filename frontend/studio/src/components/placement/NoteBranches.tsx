import { Link, useNavigate } from "@tanstack/react-router"
import { ChevronRight, FileText, Plus } from "lucide-react"
import { useTranslation } from "react-i18next"
import { NoteMenu } from "@/components/placement/TreeMenu"
import {
  DirectoryEditor,
  directoryRowProps,
} from "@/components/Sidebar/DirectoryEditor"
import { directoryKeyProps } from "@/components/Sidebar/directoryKeyboard"
import { Button } from "@/components/ui/button"
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar"
import { type Location, locationKey } from "./outline"
import { usePlacement } from "./PlacementProvider"

function NewChild({ name, location }: { name: string; location: Location }) {
  const navigate = useNavigate()
  const { isMobile, setOpenMobile } = useSidebar()
  const { t } = useTranslation()
  const label = t("placement.newChild", { name })
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      className="size-10 shrink-0 md:size-7 md:pointer-fine:opacity-0 md:pointer-fine:group-hover/directory-row:opacity-100 md:pointer-fine:group-focus-within/directory-row:opacity-100"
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
  const {
    tree,
    expanded,
    setExpanded,
    drag,
    activeId,
    records,
    draftParent,
    setDraftSlot,
    creation,
    startNoteRename,
    closeCreation,
  } = usePlacement()
  const { isMobile, setOpenMobile } = useSidebar()
  const { t } = useTranslation()
  const showDraft = draftParent === locationKey(location)
  const children = tree
    .children(location)
    .filter((node) => node.note && !(showDraft && node.note.id === activeId))
  if (!children.length && !showDraft) return null
  return (
    <SidebarMenu>
      {children.map(({ note, name, location: to }) => {
        if (!note) return null
        const open = expanded.has(note.id)
        const rename = () => startNoteRename(note)
        const hasChildren =
          tree.children(to).length || draftParent === locationKey(to)
        const toggle = hasChildren
          ? () =>
              setExpanded((prev) => {
                const next = new Set(prev)
                if (!next.delete(note.id)) next.add(note.id)
                return next
              })
          : undefined
        const keys = directoryKeyProps(rename, open, toggle)
        return (
          <SidebarMenuItem key={note.id}>
            {creation?.kind === "note" && creation.current.id === note.id ? (
              <DirectoryEditor
                target={creation}
                depth={depth}
                onClose={closeCreation}
              />
            ) : (
              <NoteMenu note={note} onRename={rename}>
                <div {...drag.dropProps(to)} {...directoryRowProps(depth)}>
                  {toggle ? (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="size-8 shrink-0 md:pointer-fine:w-6"
                      {...keys}
                      aria-expanded={open}
                      aria-label={name}
                      onClick={toggle}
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
                      {...keys}
                      onClick={() => {
                        if (isMobile) setOpenMobile(false)
                      }}
                    >
                      <FileText />
                      <span className="truncate">{name}</span>
                    </Link>
                  </SidebarMenuButton>
                  <NewChild name={name} location={to} />
                </div>
              </NoteMenu>
            )}
            {open && <NoteBranches location={to} depth={depth + 1} />}
          </SidebarMenuItem>
        )
      })}
      {showDraft && (
        <SidebarMenuItem>
          <div {...directoryRowProps(depth)}>
            <span className="size-8 shrink-0 md:pointer-fine:w-6" />
            <SidebarMenuButton
              asChild
              isActive
              className="h-10 min-w-0 flex-1 gap-1.5 md:h-8"
            >
              <div>
                <FileText />
                <div
                  ref={setDraftSlot}
                  className="min-w-0 flex-1 empty:before:text-muted-foreground empty:before:content-[attr(data-label)]"
                  data-label={t("nav.newNote")}
                />
              </div>
            </SidebarMenuButton>
          </div>
        </SidebarMenuItem>
      )}
    </SidebarMenu>
  )
}
