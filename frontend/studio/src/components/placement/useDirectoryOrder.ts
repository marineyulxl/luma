import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import {
  type CategoryDetail,
  OrganizationService,
  type SpaceDetail,
} from "@/client"
import { getApiErrorCode, getApiErrorMessage } from "@/utils"
import {
  type buildOutline,
  type Location,
  locationKey,
  unassigned,
} from "./outline"
import { useTreeDrag } from "./useTreeDrag"

type Directory = SpaceDetail | CategoryDetail
type Tree = ReturnType<typeof buildOutline>
type Edge = "before" | "after"
type Change =
  | { kind: "space"; expected_order: string[]; ordered_ids: string[] }
  | {
      kind: "category"
      item: CategoryDetail
      parent: Location
      siblings: string[]
      index: number
    }

function insertion(ids: string[], anchor: string, edge: Edge) {
  const index = ids.indexOf(anchor)
  return index < 0 ? -1 : index + Number(edge === "after")
}

function categoryChange(
  tree: Tree,
  item: CategoryDetail,
  parent: Location,
  anchor?: { id: string; edge: Edge },
): Change | undefined {
  if (
    parent.space_id !== item.space_id ||
    parent.parent_note_id ||
    tree.trail(parent).some((node) => node.location.category_id === item.id)
  )
    return
  const ids = tree
    .children(parent)
    .flatMap((node) =>
      !node.note && node.location.category_id
        ? [node.location.category_id]
        : [],
    )
  // The API checks the target order without the moving category.
  const siblings = ids.filter((id) => id !== item.id)
  const index = anchor
    ? insertion(siblings, anchor.id, anchor.edge)
    : siblings.length
  if (
    index < 0 ||
    (item.parent_id === parent.category_id && ids.indexOf(item.id) === index)
  )
    return
  return { kind: "category", item, parent, siblings, index }
}

function resolveDrop(tree: Tree, item: Directory, element: Element, y: number) {
  const row = element.closest<HTMLElement>("[data-directory-key]")
  const key = row?.dataset.directoryKey
  const target = key && tree.nodes.get(key)
  if (!row || !target) return
  const { top, height } = row.getBoundingClientRect()
  const ratio = (y - top) / height
  if (!("space_id" in item)) {
    if (!target.space || target.space.id === item.id) return
    const expected_order = tree
      .children(unassigned)
      .flatMap((n) => (n.space ? [n.space.id] : []))
    const ordered_ids = expected_order.filter((id) => id !== item.id)
    const sourceIndex = expected_order.indexOf(item.id)
    if (sourceIndex < 0) return
    // A drop in the middle of a space should swap adjacent rows in either direction.
    const upward = sourceIndex > expected_order.indexOf(target.space.id)
    const edge = ratio < (upward ? 0.6 : 0.4) ? "before" : "after"
    const index = insertion(ordered_ids, target.space.id, edge)
    if (index < 0 || index === sourceIndex) return
    ordered_ids.splice(index, 0, item.id)
    const change: Change = { kind: "space", expected_order, ordered_ids }
    return { key, edge, change }
  }
  const id = target.location.category_id
  if (item.id === id || target.location.space_id !== item.space_id) return
  if (id && (ratio < 0.28 || ratio > 0.72)) {
    const parent = tree.nodes.get(target.parent)?.location
    if (!parent) return
    const edge = ratio < 0.28 ? "before" : "after"
    const change = categoryChange(tree, item, parent, { id, edge })
    if (change) return { key, edge, change }
    return
  }
  const change = categoryChange(tree, item, target.location)
  if (change) return { key, edge: "inside", change }
}

export function useDirectoryOrder(
  ownerId: string,
  tree: Tree,
  reveal: (location: Location) => void,
) {
  const cache = useQueryClient()
  const { t } = useTranslation()
  const save = useMutation({
    mutationFn: async (change: Change) => {
      if (change.kind === "space") {
        const { expected_order, ordered_ids } = change
        await OrganizationService.spacesReorder({
          body: { expected_order, ordered_ids },
        })
      } else {
        const { item, parent, siblings, index } = change
        await OrganizationService.categoriesUpdate({
          path: { category_id: item.id },
          body: {
            parent_id: parent.category_id,
            expected_updated_at: item.updated_at,
            expected_target_order: siblings,
            sort_order: index,
          },
        })
      }
    },
    onSuccess: (_, change) => {
      if (change.kind === "category") reveal(change.parent)
    },
    onError: (error) => {
      toast.error(
        getApiErrorCode(error) === "name_conflict"
          ? t("spaces.duplicateName")
          : getApiErrorMessage(error, t("placement.failed")),
      )
    },
    onSettled: () =>
      cache.invalidateQueries({ queryKey: ["directory", ownerId] }),
  })
  const { draggable, ghost } = useTreeDrag(
    (item: Directory, element, y) =>
      save.isPending ? undefined : resolveDrop(tree, item, element, y),
    (_, target) => save.mutate(target.change),
  )
  return {
    draggable,
    ghost,
    dropProps(location: Location) {
      const key = locationKey(location)
      return {
        "data-directory-key": key,
        "data-insert":
          ghost?.target?.key === key ? ghost.target.edge : undefined,
      }
    },
    moveCategory(item: CategoryDetail, parent: Location) {
      if (item.parent_id === parent.category_id || save.isPending) return
      const change = categoryChange(tree, item, parent)
      if (change) save.mutate(change)
    },
  }
}
