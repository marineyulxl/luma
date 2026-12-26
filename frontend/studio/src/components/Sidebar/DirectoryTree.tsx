import { useQuery } from "@tanstack/react-query"
import { Link, useNavigate, useSearch } from "@tanstack/react-router"
import { ChevronRight, FolderPlus, Plus, SquarePen } from "lucide-react"
import { type ReactNode, useMemo, useRef } from "react"
import { useTranslation } from "react-i18next"
import type { CategoryDetail, SpaceDetail } from "@/client"
import { NoteBranches } from "@/components/placement/NoteBranches"
import { locationKey } from "@/components/placement/outline"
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
import { directoryKeys, listCategories, listSpaces } from "./directoryApi"
import { directoryKeyProps } from "./directoryKeyboard"

type TreeProps = {
  ownerId: string
  expanded: ReadonlySet<string>
  toggle: (id: string) => void
}

function directoryLocation(node: SpaceDetail | CategoryDetail) {
  return {
    space_id: "space_id" in node ? node.space_id : node.id,
    category_id: "space_id" in node ? node.id : null,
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
  directory: SpaceDetail | CategoryDetail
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
    startCategory,
    startRename,
    setRemoval,
    setTarget,
    creation,
    closeCreation,
  } = usePlacement()
  const location = directoryLocation(directory)
  const spaceId = location.space_id
  const categoryId = location.category_id ?? undefined
  const creatingHere =
    creation?.kind === "category" &&
    creation.spaceId === spaceId &&
    creation.parentId === categoryId
  const menu = useRef<HTMLButtonElement>(null)
  const { isMobile, setOpenMobile } = useSidebar()
  const navigate = useNavigate()
  const menuAction = useRef<"note" | "category" | null>(null)
  function handleMenuClose(event: Event) {
    const action = menuAction.current
    if (!action) return
    event.preventDefault()
    menuAction.current = null
    // Mount the inline input after the menu releases focus, even in a scrolled tree.
    if (action === "category") {
      startCategory(spaceId, categoryId)
      return
    }
    if (isMobile) setOpenMobile(false)
    void navigate({
      to: "/",
      search: { ...destination, draft: crypto.randomUUID() },
    })
  }

  const { space, category } = useSearch({ strict: false })
  const destination = { space: spaceId, category: categoryId }
  const rename = () => startRename(directory)
  const keys = directoryKeyProps(rename, expanded, onToggle)
  const renaming =
    creation?.kind === "rename" && creation.current.id === directory.id
  const createLabel = t("spaces.createIn", { name: directory.name })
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
          onMove={
            "space_id" in directory ? () => setTarget(directory) : undefined
          }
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
                className="size-8 shrink-0 md:pointer-fine:w-6"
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
                className="size-8 shrink-0 md:pointer-fine:w-6"
              />
            )}
            <SidebarMenuButton
              asChild
              isActive={
                !activeId &&
                !draftParent &&
                (category ?? space) === directory.id
              }
              className="h-10 min-w-0 flex-1 gap-1.5 md:h-8"
            >
              <Link
                to="/records"
                search={destination}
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
                  className="size-10 shrink-0 transition-opacity motion-reduce:transition-none md:size-7 md:pointer-fine:opacity-0 md:pointer-fine:group-hover/directory-row:opacity-100 md:pointer-fine:group-focus-within/directory-row:opacity-100 md:pointer-fine:data-[state=open]:opacity-100"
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
                    menuAction.current = "category"
                  }}
                >
                  <FolderPlus />
                  {t("spaces.newCategory")}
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

function CategoryBranch({
  category,
  groups,
  depth,
  ...tree
}: TreeProps & {
  category: CategoryDetail
  groups: Map<string | null, CategoryDetail[]>
  depth: number
}) {
  const { tree: outline, draftParent } = usePlacement()
  const location = directoryLocation(category)
  const hasNotes =
    draftParent === locationKey(location) ||
    outline.children(location).some((node) => node.note)
  const children = groups.get(category.id) ?? []
  return (
    <DirectoryRow
      directory={category}
      ownerId={tree.ownerId}
      depth={depth}
      expanded={tree.expanded.has(category.id)}
      onToggle={
        children.length || hasNotes ? () => tree.toggle(category.id) : undefined
      }
    >
      {children.length > 0 && (
        <SidebarMenu>
          {children.map((child) => (
            <CategoryBranch
              key={child.id}
              category={child}
              depth={depth + 1}
              groups={groups}
              {...tree}
            />
          ))}
        </SidebarMenu>
      )}
    </DirectoryRow>
  )
}

function SpaceBranch({ space, ...tree }: TreeProps & { space: SpaceDetail }) {
  const { t } = useTranslation()
  const expanded = tree.expanded.has(space.id)
  const categories = useQuery({
    queryKey: directoryKeys.categories(tree.ownerId, space.id),
    queryFn: ({ signal }) => listCategories(space.id, signal),
    enabled: expanded,
  })
  const groups = useMemo(() => {
    const byParent = new Map<string | null, CategoryDetail[]>()
    for (const category of categories.data ?? []) {
      const group = byParent.get(category.parent_id)
      if (group) group.push(category)
      else byParent.set(category.parent_id, [category])
    }
    return byParent
  }, [categories.data])

  return (
    <DirectoryRow
      directory={space}
      ownerId={tree.ownerId}
      depth={0}
      expanded={expanded}
      onToggle={() => tree.toggle(space.id)}
    >
      {categories.isPending && (
        <DirectoryStatus>{t("spaces.loading")}</DirectoryStatus>
      )}
      {categories.isError && (
        <DirectoryStatus onRetry={() => void categories.refetch()}>
          {t("spaces.loadFailed")}
        </DirectoryStatus>
      )}
      {categories.data && (
        <SidebarMenu>
          {(groups.get(null) ?? []).map((category) => (
            <CategoryBranch
              key={category.id}
              category={category}
              depth={1}
              groups={groups}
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
          {t("spaces.retry")}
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
    startSpace,
    closeCreation,
    tree: outline,
  } = usePlacement()
  const newSpace = creation?.kind === "space" ? creation : undefined
  const spaces = useQuery({
    queryKey: directoryKeys.spaces(ownerId),
    queryFn: ({ signal }) => listSpaces(signal),
  })
  const tree: TreeProps = {
    ownerId,
    expanded,
    toggle: (id) => {
      if (expanded.has(id) && creation?.kind === "category") {
        const { spaceId, parentId } = creation
        const path = outline.trail({
          space_id: spaceId,
          category_id: parentId ?? null,
          parent_note_id: null,
        })
        if (
          spaceId === id ||
          parentId === id ||
          path.some((node) => node.location.category_id === id)
        )
          closeCreation()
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
        <SidebarGroupLabel>{t("nav.spaces")}</SidebarGroupLabel>
        {!newSpace && spaces.data?.length !== 0 && (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="size-10 md:size-7"
            aria-label={t("spaces.newSpace")}
            title={t("spaces.newSpace")}
            onClick={() => startSpace()}
          >
            <Plus />
          </Button>
        )}
      </div>
      {spaces.isPending && (
        <DirectoryStatus>{t("spaces.loading")}</DirectoryStatus>
      )}
      {spaces.isError && (
        <DirectoryStatus onRetry={() => void spaces.refetch()}>
          {t("spaces.loadFailed")}
        </DirectoryStatus>
      )}
      {!newSpace && spaces.data?.length === 0 && (
        <button
          type="button"
          onClick={() => startSpace()}
          className="space-create"
        >
          <Plus />
          {t("spaces.newSpace")}
        </button>
      )}
      {newSpace && (
        <DirectoryEditor target={newSpace} onClose={closeCreation} />
      )}
      <SidebarMenu>
        {spaces.data?.map((space) => (
          <SpaceBranch key={space.id} space={space} {...tree} />
        ))}
      </SidebarMenu>
    </SidebarGroup>
  )
}
