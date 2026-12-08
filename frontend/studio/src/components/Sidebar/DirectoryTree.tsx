import { useQuery, useQueryClient } from "@tanstack/react-query"
import { ChevronRight, Ellipsis, Pencil, Plus } from "lucide-react"
import { type ReactNode, useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import type { CategoryDetail, SpaceDetail } from "@/client"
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

function DirectoryRow({
  directory,
  ownerId,
  depth,
  expanded,
  onToggle,
  onEdit,
  onAdd,
  children,
}: {
  directory: SpaceDetail | CategoryDetail
  ownerId: string
  depth: number
  expanded: boolean
  onToggle?: () => void
  onEdit: (trigger: HTMLElement | null) => void
  onAdd: (trigger: HTMLElement | null) => void
  children?: ReactNode
}) {
  const { t } = useTranslation()
  const menu = useRef<HTMLButtonElement>(null)
  const label = (
    <>
      <ChevronRight
        className={cn(
          "size-3 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none",
          expanded && "rotate-90",
          !onToggle && "invisible",
        )}
      />
      <DirectoryIcon icon={directory.icon} ownerId={ownerId} />
      <span className="truncate">{directory.name}</span>
    </>
  )

  return (
    <SidebarMenuItem>
      <div
        className="flex items-center"
        style={{ paddingInlineStart: Math.min(depth, 5) * 10 }}
      >
        {onToggle ? (
          <SidebarMenuButton
            className="h-10 min-w-0 flex-1 gap-1.5 md:h-8"
            aria-expanded={expanded}
            onClick={onToggle}
          >
            {label}
          </SidebarMenuButton>
        ) : (
          <div className="flex h-10 min-w-0 flex-1 items-center gap-1.5 rounded-md ps-2 text-sm text-sidebar-foreground md:h-8">
            {label}
          </div>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              ref={menu}
              type="button"
              variant="ghost"
              size="icon-sm"
              className="size-10 shrink-0 md:size-7"
              aria-label={t("spaces.menu", { name: directory.name })}
            >
              <Ellipsis />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" sideOffset={4}>
            <DropdownMenuItem onSelect={() => onEdit(menu.current)}>
              <Pencil />
              {t("spaces.edit")}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onAdd(menu.current)}>
              <Plus />
              {t("spaces.newCategory")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {expanded && children}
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
  const children = groups.get(category.id) ?? []
  return (
    <DirectoryRow
      directory={category}
      ownerId={tree.ownerId}
      depth={depth}
      expanded={tree.expanded.has(category.id)}
      onToggle={children.length ? () => tree.toggle(category.id) : undefined}
      onEdit={(trigger) =>
        tree.openEditor(
          {
            kind: "category",
            spaceId: category.space_id,
            current: category,
          },
          trigger,
        )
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
      onEdit={(trigger) =>
        tree.openEditor({ kind: "space", current: space }, trigger)
      }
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
  const createButton = useRef<HTMLButtonElement>(null)
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set())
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
    <SidebarGroup className="group-data-[collapsible=icon]:hidden">
      <div className="flex items-center justify-between">
        <SidebarGroupLabel>{t("nav.spaces")}</SidebarGroupLabel>
        <Button
          ref={createButton}
          type="button"
          variant="ghost"
          size="icon-sm"
          className="size-10 md:size-7"
          aria-label={t("spaces.newSpace")}
          title={t("spaces.newSpace")}
          onClick={() =>
            tree.openEditor({ kind: "space" }, createButton.current)
          }
        >
          <Plus />
        </Button>
      </div>
      {spaces.isPending && (
        <DirectoryStatus>{t("spaces.loading")}</DirectoryStatus>
      )}
      {spaces.isError && (
        <DirectoryStatus onRetry={() => void spaces.refetch()}>
          {t("spaces.loadFailed")}
        </DirectoryStatus>
      )}
      {spaces.data?.length === 0 && (
        <DirectoryStatus>{t("spaces.empty")}</DirectoryStatus>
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
          }}
        />
      )}
    </SidebarGroup>
  )
}
