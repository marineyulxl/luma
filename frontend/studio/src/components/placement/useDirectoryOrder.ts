import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { type FolderDetail, OrganizationService } from "@/client"
import { getApiErrorCode, getApiErrorMessage } from "@/utils"
import {
  type buildOutline,
  type Location,
  locationKey,
  unassigned,
} from "./outline"
import { useTreeDrag } from "./useTreeDrag"

type Directory = FolderDetail
type Tree = ReturnType<typeof buildOutline>
type Edge = "before" | "after"
type Change = {
  item: FolderDetail
  parent: Location
  siblings: string[]
  index: number
}

function insertion(ids: string[], anchor: string, edge: Edge) {
  const index = ids.indexOf(anchor)
  return index < 0 ? -1 : index + Number(edge === "after")
}

function folderChange(
  tree: Tree,
  item: FolderDetail,
  parent: Location,
  anchor?: { id: string; edge: Edge },
): Change | undefined {
  if (
    parent.parent_note_id ||
    tree.trail(parent).some((node) => node.location.folder_id === item.id)
  )
    return
  const ids = tree.childFolders(parent).map((folder) => folder.id)
  // The API checks the target order without the moving folder.
  const siblings = ids.filter((id) => id !== item.id)
  const index = anchor
    ? insertion(siblings, anchor.id, anchor.edge)
    : siblings.length
  if (
    index < 0 ||
    (item.parent_id === parent.folder_id && ids.indexOf(item.id) === index)
  )
    return
  return { item, parent, siblings, index }
}

function resolveDrop(tree: Tree, item: Directory, element: Element, y: number) {
  const row = element.closest<HTMLElement>("[data-directory-key]")
  const key = row?.dataset.directoryKey
  const target = key && tree.nodes.get(key)
  if (!row || !target) return
  const { top, height } = row.getBoundingClientRect()
  const ratio = (y - top) / height
  if (!target.folder) return
  const id = target.location.folder_id
  if (item.id === id) return
  if (id && (ratio < 0.28 || ratio > 0.72)) {
    const parent = tree.nodes.get(target.parent)?.location ?? unassigned
    const edge = ratio < 0.28 ? "before" : "after"
    const change = folderChange(tree, item, parent, { id, edge })
    if (change) return { key, edge, change }
    return
  }
  const change = folderChange(tree, item, target.location)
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
      const { item, parent, siblings, index } = change
      await OrganizationService.foldersUpdate({
        path: { folder_id: item.id },
        body: {
          parent_id: parent.folder_id,
          expected_updated_at: item.updated_at,
          expected_target_order: siblings,
          sort_order: index,
        },
      })
    },
    onSuccess: (_, change) => {
      reveal(change.parent)
    },
    onError: (error) => {
      toast.error(
        getApiErrorCode(error) === "name_conflict"
          ? t("folders.duplicateName")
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
    moveFolder(item: FolderDetail, parent: Location) {
      if (item.parent_id === parent.folder_id || save.isPending) return
      const change = folderChange(tree, item, parent)
      if (change) save.mutate(change)
    },
  }
}
