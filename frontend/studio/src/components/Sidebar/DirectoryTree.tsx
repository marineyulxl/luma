import * as ContextMenu from "@radix-ui/react-context-menu"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Link, useNavigate, useRouter, useSearch } from "@tanstack/react-router"
import { ChevronRight, Ellipsis, Pencil, Plus, SquarePen } from "lucide-react"
import {
  type ComponentType,
  type ReactNode,
  useMemo,
  useRef,
  useState,
} from "react"
import { useTranslation } from "react-i18next"
import type { CategoryDetail, SpaceDetail } from "@/client"
import {
  directoryRowProps,
  NewChild,
  NoteBranches,
} from "@/components/placement/NoteBranches"
import {
  locationKey,
  outlineKey,
  unassigned,
} from "@/components/placement/outline"
import { usePlacement } from "@/components/placement/PlacementProvider"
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
import { DirectoryEditor } from "./DirectoryEditor"
import { DirectoryIcon } from "./DirectoryIcon"
import {
  type DirectoryEditorTarget,
  directoryKeys,
  listCategories,
  listSpaces,
} from "./directoryApi"

type OpenEditor = (
  target: DirectoryEditorTarget,
  trigger: HTMLElement | null,
) => void
type TreeProps = {
  ownerId: string
  expanded: ReadonlySet<string>
  toggle: (id: string) => void
  openEditor: OpenEditor
}

function DirectoryMenuItems({
  Item,
  directory,
  onNavigate,
  onEdit,
  onAdd,
}: {
  Item: ComponentType<{
    asChild?: boolean
    children: ReactNode
    className?: string
    onSelect?: () => void
  }>
  directory: SpaceDetail | CategoryDetail
  onNavigate: () => void
  onEdit: () => void
  onAdd: () => void
}) {
  const { t } = useTranslation()
  const [draft] = useState(() => crypto.randomUUID())
  const itemStyle =
    "flex cursor-default select-none items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-hidden focus:bg-accent focus:text-accent-foreground [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground"
  return (
    <>
      <Item asChild className={itemStyle}>
        <Link
          to="/"
          search={{
            draft,
            space: "space_id" in directory ? directory.space_id : directory.id,
            category: "space_id" in directory ? directory.id : undefined,
          }}
          onClick={onNavigate}
        >
          <SquarePen />
          {t("spaces.newNoteHere")}
        </Link>
      </Item>
      <Item className={itemStyle} onSelect={onEdit}>
        <Pencil />
        {t("spaces.edit")}
      </Item>
      <Item className={itemStyle} onSelect={onAdd}>
        <Plus />
        {t("spaces.newCategory")}
      </Item>
    </>
  )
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
  onAdd,
  children,
}: {
  directory: SpaceDetail | CategoryDetail
  ownerId: string
  depth: number
  expanded: boolean
  onToggle?: () => void
  onAdd: (trigger: HTMLElement | null) => void
  children?: ReactNode
}) {
  const { t } = useTranslation()
  const { drag, activeId, draftParent } = usePlacement()
  const location = directoryLocation(directory)
  const menu = useRef<HTMLButtonElement>(null)
  const { isMobile, setOpenMobile } = useSidebar()
  const navigate = useNavigate()
  const { space, category } = useSearch({ strict: false })
  const actions = {
    directory,
    onNavigate: () => {
      if (isMobile) setOpenMobile(false)
    },
    onEdit: () => {
      if (isMobile) setOpenMobile(false)
      void navigate({
        to: "/records",
        search: {
          space: "space_id" in directory ? directory.space_id : directory.id,
          category: "space_id" in directory ? directory.id : undefined,
          edit: true,
        },
      })
    },
    onAdd: () => onAdd(menu.current),
  }
  const label = (
    <>
      <DirectoryIcon icon={directory.icon} ownerId={ownerId} />
      <span className="truncate">{directory.name}</span>
    </>
  )

  return (
    <SidebarMenuItem>
      <ContextMenu.Root>
        <ContextMenu.Trigger asChild>
          <div {...drag.dropProps(location)} {...directoryRowProps(depth)}>
            {onToggle ? (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="size-8 shrink-0 md:pointer-fine:w-6"
                aria-label={directory.name}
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
                search={{
                  space:
                    "space_id" in directory ? directory.space_id : directory.id,
                  category: "space_id" in directory ? directory.id : undefined,
                }}
                onClick={() => {
                  if (isMobile) setOpenMobile(false)
                }}
              >
                {label}
              </Link>
            </SidebarMenuButton>
            <NewChild
              name={directory.name}
              location={location}
              className="size-10 shrink-0 md:size-7 md:pointer-fine:opacity-0 md:pointer-fine:group-hover/directory-row:opacity-100 md:pointer-fine:group-focus-within/directory-row:opacity-100"
            />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  ref={menu}
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="size-10 shrink-0 transition-opacity motion-reduce:transition-none md:size-7 md:pointer-fine:opacity-0 md:pointer-fine:group-hover/directory-row:opacity-100 md:pointer-fine:group-focus-within/directory-row:opacity-100 md:pointer-fine:data-[state=open]:opacity-100"
                  aria-label={t("spaces.menu", { name: directory.name })}
                >
                  <Ellipsis />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" sideOffset={4}>
                <DirectoryMenuItems Item={DropdownMenuItem} {...actions} />
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </ContextMenu.Trigger>
        <ContextMenu.Portal>
          <ContextMenu.Content
            aria-label={t("spaces.menu", { name: directory.name })}
            className="z-50 min-w-32 max-h-(--radix-context-menu-content-available-height) overflow-y-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-md"
          >
            <DirectoryMenuItems Item={ContextMenu.Item} {...actions} />
          </ContextMenu.Content>
        </ContextMenu.Portal>
      </ContextMenu.Root>
      {expanded && (
        <>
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
      onAdd={(trigger) =>
        tree.openEditor(
          {
            kind: "category",
            spaceId: category.space_id,
            parentId: category.id,
          },
          trigger,
        )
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
      onAdd={(trigger) =>
        tree.openEditor({ kind: "category", spaceId: space.id }, trigger)
      }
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
  const queryClient = useQueryClient()
  const router = useRouter()
  const { expanded, setExpanded, newSpace, startSpace, closeSpace } =
    usePlacement()
  const [editor, setEditor] = useState<{
    target: DirectoryEditorTarget
    trigger: HTMLElement | null
  }>()
  const spaces = useQuery({
    queryKey: directoryKeys.spaces(ownerId),
    queryFn: ({ signal }) => listSpaces(signal),
  })
  const tree: TreeProps = {
    ownerId,
    expanded,
    toggle: (id) =>
      setExpanded((current) => {
        const next = new Set(current)
        if (next.has(id)) next.delete(id)
        else next.add(id)
        return next
      }),
    openEditor: (target, trigger) => setEditor({ target, trigger }),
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
        <DirectoryEditor
          target={{ kind: "space" }}
          ownerId={ownerId}
          returnFocus={null}
          onClose={closeSpace}
          onSaved={async (id) => {
            await queryClient.invalidateQueries({
              queryKey: directoryKeys.spaces(ownerId),
            })
            if (newSpace.href === router.state.location.href)
              newSpace.choose?.({ ...unassigned, space_id: id })
          }}
        />
      )}
      <SidebarMenu>
        {spaces.data?.map((space) => (
          <SpaceBranch key={space.id} space={space} {...tree} />
        ))}
      </SidebarMenu>
      {editor && (
        <DirectoryEditor
          target={editor.target}
          ownerId={ownerId}
          returnFocus={editor.trigger}
          onClose={() => setEditor(undefined)}
          onSaved={async () => {
            const { target } = editor
            void queryClient.invalidateQueries({
              queryKey: outlineKey(ownerId),
            })
            if (target.kind === "category") {
              if (!target.current) {
                setExpanded(
                  (current) =>
                    new Set([
                      ...current,
                      target.spaceId,
                      target.parentId ?? target.spaceId,
                    ]),
                )
              }
              await queryClient.invalidateQueries({
                queryKey: directoryKeys.categories(ownerId, target.spaceId),
              })
            } else {
              await queryClient.invalidateQueries({
                queryKey: directoryKeys.spaces(ownerId),
              })
            }
            if (target.kind === "space" && target.current) {
              await queryClient.invalidateQueries({
                queryKey: directoryKeys.spaceDetail(ownerId, target.current.id),
              })
            }
          }}
        />
      )}
    </SidebarGroup>
  )
}
