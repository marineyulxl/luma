import { Link, useNavigate, useParams } from "@tanstack/react-router"
import { ChevronRight, FolderPlus, Plus, SquarePen } from "lucide-react"
import { type ReactNode, useRef } from "react"
import { useTranslation } from "react-i18next"
import type { FolderDetail } from "@/client"
import { NoteBranches } from "@/components/placement/NoteBranches"
import { locationKey, unassigned } from "@/components/placement/outline"
import { usePlacement } from "@/components/placement/PlacementProvider"
import { itemStyle, menuStyle, TreeMenu } from "@/components/placement/TreeMenu"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar"
import { cn } from "@/lib/utils"
import { DirectoryEditor, directoryRowProps } from "./DirectoryEditor"
import { DirectoryIcon } from "./DirectoryIcon"
import { directoryKeyProps } from "./directoryKeyboard"

type TreeProps = {
  ownerId: string
  expanded: ReadonlySet<string>
  toggle: (id: string) => void
}

function directoryLocation(node: FolderDetail) {
  return {
    folder_id: node.id,
    parent_note_id: null,
  }
}

function DirectoryRow({
  directory,
  ownerId,
  depth,
  expanded,
  onToggle,
  children,
}: {
  directory: FolderDetail
  ownerId: string
  depth: number
  expanded: boolean
  onToggle?: () => void
  children?: ReactNode
}) {
  const { t } = useTranslation()
  const {
    drag,
    directoryOrder,
    activeId,
    draftParent,
    startFolder,
    startRename,
    setRemoval,
    setTarget,
    creation,
    closeCreation,
  } = usePlacement()
  const location = directoryLocation(directory)
  const creatingHere =
    creation?.kind === "folder" && creation.parentId === directory.id
  const menu = useRef<HTMLButtonElement>(null)
  const { isMobile, setOpenMobile } = useSidebar()
  const navigate = useNavigate()
  const menuAction = useRef<"note" | "folder" | null>(null)
  function handleMenuClose(event: Event) {
    const action = menuAction.current
    if (!action) return
    event.preventDefault()
    menuAction.current = null
    // Mount the inline input after the menu releases focus, even in a scrolled tree.
    if (action === "folder") {
      startFolder(directory.id)
      return
    }
    if (isMobile) setOpenMobile(false)
    void navigate({
      to: "/",
      search: { ...destination, draft: crypto.randomUUID() },
    })
  }

  const { folderId } = useParams({ strict: false })
  const destination = { folder: directory.id }
  const rename = () => startRename(directory)
  const keys = directoryKeyProps(rename, expanded, onToggle)
  const renaming =
    creation?.kind === "rename" && creation.current.id === directory.id
  const createLabel = t("folders.createIn", { name: directory.name })
  const label = (
    <>
      <DirectoryIcon
        icon={directory.icon}
        ownerId={ownerId}
        className="directory-grip"
      />
      <span className="truncate">{directory.name}</span>
    </>
  )

  return (
    <SidebarMenuItem>
      {renaming ? (
        <DirectoryEditor
          target={creation}
          depth={depth}
          onClose={closeCreation}
        />
      ) : (
        <TreeMenu
          name={directory.name}
          onRename={rename}
          onDelete={() => setRemoval({ kind: "directory", item: directory })}
          onMove={() => setTarget(directory)}
        >
          <div
            {...drag.dropProps(location)}
            {...directoryOrder.dropProps(location)}
            {...directoryRowProps(depth)}
          >
            {onToggle ? (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="size-8 shrink-0 md:h-7.5 md:pointer-fine:w-6"
                aria-label={directory.name}
                {...keys}
                aria-expanded={expanded}
                onClick={onToggle}
              >
                <ChevronRight
                  className={cn("size-3", expanded && "rotate-90")}
                />
              </Button>
            ) : (
              <span
                aria-hidden="true"
                className="size-8 shrink-0 md:h-7.5 md:pointer-fine:w-6"
              />
            )}
            <SidebarMenuButton
              asChild
              isActive={!activeId && !draftParent && folderId === directory.id}
              className="h-10 min-w-0 flex-1 gap-1.5 md:h-7.5 md:py-1.25"
            >
              <Link
                to="/f/$folderId"
                params={{ folderId: directory.id }}
                {...directoryOrder.draggable(directory)}
                {...keys}
                onClick={() => {
                  if (isMobile) setOpenMobile(false)
                }}
              >
                {label}
              </Link>
            </SidebarMenuButton>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  ref={menu}
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="size-10 shrink-0 transition-opacity motion-reduce:transition-none md:size-7.5 md:pointer-fine:opacity-0 md:pointer-fine:group-hover/directory-row:opacity-100 md:pointer-fine:group-focus-within/directory-row:opacity-100 md:pointer-fine:data-[state=open]:opacity-100"
                  aria-label={createLabel}
                  title={createLabel}
                >
                  <Plus />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                className={menuStyle}
                align="end"
                sideOffset={4}
                onCloseAutoFocus={handleMenuClose}
              >
                <DropdownMenuItem
                  className={itemStyle}
                  onSelect={() => {
                    menuAction.current = "note"
                  }}
                >
                  <SquarePen />
                  {t("nav.newNote")}
                </DropdownMenuItem>
                <DropdownMenuItem
                  className={itemStyle}
                  onSelect={() => {
                    menuAction.current = "folder"
                  }}
                >
                  <FolderPlus />
                  {t("folders.newFolder")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </TreeMenu>
      )}
      {expanded && (
        <>
          {creatingHere && (
            <DirectoryEditor
              depth={depth + 1}
              target={creation}
              onClose={(restore) => {
                closeCreation()
                if (restore) menu.current?.focus({ preventScroll: true })
              }}
            />
          )}
          {children}
          <NoteBranches location={location} depth={depth + 1} />
        </>
      )}
    </SidebarMenuItem>
  )
}

function FolderBranch({
  folder,
  depth,
  ...tree
}: TreeProps & {
  folder: FolderDetail
  depth: number
}) {
  const { tree: outline, draftParent } = usePlacement()
  const location = directoryLocation(folder)
  const hasNotes =
    draftParent === locationKey(location) ||
    outline.children(location).some((node) => node.note)
  const children = outline.childFolders(location)
  return (
    <DirectoryRow
      directory={folder}
      ownerId={tree.ownerId}
      depth={depth}
      expanded={tree.expanded.has(folder.id)}
      onToggle={
        children.length || hasNotes ? () => tree.toggle(folder.id) : undefined
      }
    >
      {children.length > 0 && (
        <SidebarMenu>
          {children.map((child) => (
            <FolderBranch
              key={child.id}
              folder={child}
              depth={depth + 1}
              {...tree}
            />
          ))}
        </SidebarMenu>
      )}
    </DirectoryRow>
  )
}

function DirectoryStatus({
  children,
  onRetry,
}: {
  children: ReactNode
  onRetry?: () => void
}) {
  const { t } = useTranslation()
  return (
    <div role="status" className="px-2 py-1 text-xs text-muted-foreground">
      {children}
      {onRetry && (
        <button type="button" className="ms-2 underline" onClick={onRetry}>
          {t("folders.retry")}
        </button>
      )}
    </div>
  )
}

export function DirectoryTree({ ownerId }: { ownerId: string }) {
  const { t } = useTranslation()
  const {
    expanded,
    setExpanded,
    creation,
    folders,
    startFolder,
    closeCreation,
    tree: outline,
  } = usePlacement()
  const newFolder =
    creation?.kind === "folder" && !creation.parentId ? creation : undefined
  const roots = outline.childFolders(unassigned)
  const tree: TreeProps = {
    ownerId,
    expanded,
    toggle: (id) => {
      if (expanded.has(id) && creation?.kind === "folder") {
        const path = outline.trail({
          ...unassigned,
          folder_id: creation.parentId ?? null,
        })
        if (path.some((node) => node.folder?.id === id)) closeCreation()
      }
      setExpanded((current) => {
        const next = new Set(current)
        if (next.has(id)) next.delete(id)
        else next.add(id)
        return next
      })
    },
  }

  return (
    <SidebarGroup className="px-3 group-data-[collapsible=icon]:hidden">
      <div className="flex items-center justify-between">
        <SidebarGroupLabel>{t("nav.knowledge")}</SidebarGroupLabel>
        {!newFolder && folders.data?.length !== 0 && (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="size-10 md:size-7"
            aria-label={t("folders.newFolder")}
            title={t("folders.newFolder")}
            onClick={() => startFolder()}
          >
            <Plus />
          </Button>
        )}
      </div>
      {folders.isPending && (
        <DirectoryStatus>{t("folders.loading")}</DirectoryStatus>
      )}
      {folders.isError && (
        <DirectoryStatus onRetry={() => void folders.refetch()}>
          {t("folders.loadFailed")}
        </DirectoryStatus>
      )}
      {!newFolder && folders.data?.length === 0 && (
        <button
          type="button"
          onClick={() => startFolder()}
          className="folder-create"
        >
          <Plus />
          {t("folders.newFolder")}
        </button>
      )}
      {newFolder && (
        <DirectoryEditor target={newFolder} onClose={closeCreation} />
      )}
      <SidebarMenu>
        {roots.map((folder) => (
          <FolderBranch key={folder.id} folder={folder} depth={0} {...tree} />
        ))}
      </SidebarMenu>
    </SidebarGroup>
  )
}
