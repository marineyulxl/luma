import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useRouterState, useSearch } from "@tanstack/react-router"
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
} from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import {
  type CategoryDetail,
  ContentService,
  type NoteNode,
  type SpaceDetail,
} from "@/client"
import { directoryKeys, listSpaces } from "@/components/Sidebar/directoryApi"
import { useSidebar } from "@/components/ui/sidebar"
import { recordsView } from "@/lib/noteNavigation"
import { getApiErrorCode, getApiErrorMessage } from "@/utils"
import {
  buildOutline,
  type Location,
  locationKey,
  locationOf,
  outlineKey,
} from "./outline"
import type { Removal } from "./RemovalDialog"
import { useDirectoryExpansion } from "./useDirectoryExpansion"
import { useDirectoryOrder } from "./useDirectoryOrder"
import { useNoteDrag } from "./useNoteDrag"
import "./placement.css"

export type DirectoryCreation = { href: string } & (
  | { kind: "space"; choose?: (location: Location) => void }
  | { kind: "note"; current: NoteNode }
  | { kind: "rename"; current: SpaceDetail | CategoryDetail }
  | { kind: "category"; spaceId: string; parentId?: string }
)

// A successful flush may still be an empty draft with no database row.
type EditorSnapshot = { note: Pick<NoteNode, "id" | "version"> | null }

function useController(ownerId: string, showNavigation: () => void) {
  const { t } = useTranslation()
  const cache = useQueryClient()
  const { isMobile, open, openMobile, setOpen, setOpenMobile } = useSidebar()
  const href = useRouterState({ select: (s) => s.location.href })
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const search = useSearch({ strict: false })
  const [creation, setCreation] = useState<DirectoryCreation>()
  function startSpace(choose?: (loc: Location) => void) {
    showNavigation()
    if (isMobile) setOpenMobile(true)
    else setOpen(true)
    setCreation({ kind: "space", choose, href })
  }
  function startCategory(spaceId: string, parentId?: string) {
    const id = parentId ?? spaceId
    setExpanded((prev) => (prev.has(id) ? prev : new Set([...prev, id])))
    setCreation({ kind: "category", spaceId, parentId, href })
  }
  useEffect(() => {
    if (creation && (href !== creation.href || (isMobile && !openMobile)))
      setCreation(undefined)
  }, [href, isMobile, openMobile, creation])
  const [target, setTarget] = useState<NoteNode | CategoryDetail>()
  const [removal, setRemoval] = useState<Removal>()
  const flushNote = useRef<(() => Promise<EditorSnapshot | undefined>) | null>(
    null,
  )
  const editorTitle = useRef<{
    id: string
    title: string
    rename: (title: string) => Promise<void>
  } | null>(null)
  const [renameId, setRenameId] = useState<string>()
  const [oldest, setOldest] = useState(false)
  const [savedDraft, setSavedDraft] = useState<{ draft: string; id: string }>()
  const activeId =
    search.note ??
    (search.draft === savedDraft?.draft ? savedDraft?.id : undefined)
  const { expanded, setExpanded, revealed } = useDirectoryExpansion(
    ownerId,
    activeId,
  )
  const [draftSlot, setDraftSlot] = useState<HTMLDivElement | null>(null)
  const [keepDraftRow, setKeepDraftRow] = useState(false)
  const [relocated, setRelocated] = useState<{
    href: string
    location: Location
  }>()
  const { space, category, parent } = search
  const draftLocation = useMemo(
    () =>
      relocated?.href === href
        ? relocated.location
        : {
            space_id: space ?? null,
            category_id: category ?? null,
            parent_note_id: parent ?? null,
          },
    [href, space, category, parent, relocated],
  )
  const busy = useRef(false)
  const [moving, setMoving] = useState(false)
  const spaces = useQuery({
    queryKey: directoryKeys.spaces(ownerId),
    queryFn: ({ signal }) => listSpaces(signal),
  })
  const outline = useQuery({
    queryKey: outlineKey(ownerId),
    queryFn: async ({ signal }) =>
      (await ContentService.outline({ signal })).data,
  })
  const tree = useMemo(
    () => buildOutline(spaces.data ?? [], outline.data, t("note.untitled")),
    [spaces.data, outline.data, t],
  )
  const active = activeId ? tree.notes.get(activeId) : undefined
  const directoryDraft =
    pathname === "/" && space && !search.note ? href : undefined
  const parentKey = locationKey(draftLocation)
  const draftParent =
    directoryDraft &&
    (!active || (keepDraftRow && locationKey(active) === parentKey))
      ? parentKey
      : undefined
  const showDraftSidebar = useEffectEvent(() => {
    if (isMobile) return
    showNavigation()
    if (!open) setOpen(true)
  })
  useEffect(() => {
    if (directoryDraft) showDraftSidebar()
  }, [directoryDraft])
  const reveal = useCallback(
    (to: Location) => {
      const path = tree
        .trail(to)
        .map(
          (n) => n.note?.id ?? n.location.category_id ?? n.location.space_id!,
        )
      if (to.space_id && !path.length) path.push(to.space_id)
      setExpanded((prev) =>
        path.every((id) => prev.has(id)) ? prev : new Set([...prev, ...path]),
      )
    },
    [tree, setExpanded],
  )
  useEffect(() => {
    if (!activeId) revealed.current = undefined
    if (isMobile || !active || !spaces.data || revealed.current === active.id)
      return
    revealed.current = active.id
    reveal(active)
  }, [activeId, active, isMobile, reveal, revealed, spaces.data])
  useEffect(() => {
    if (!draftParent || (isMobile && !openMobile)) return
    reveal(draftLocation)
  }, [draftParent, draftLocation, isMobile, openMobile, reveal])
  async function renameNote(note: NoteNode, title: string) {
    if (note.id === activeId) {
      const live = editorTitle.current
      if (live?.id !== note.id) throw new Error("Editor not ready")
      return live.rename(title)
    }

    // NoteSave requires a body. Keep the version from when renaming began.
    const path = { content_id: note.id }
    const { data: original } = await ContentService.read({ path })
    try {
      const { data } = await ContentService.update({
        path,
        body: { title, body: original.body, expected_version: note.version },
      })
      cache.setQueryData(["note", ownerId, note.id], data)
    } catch (error) {
      if (getApiErrorCode(error) === "version_conflict")
        void cache.invalidateQueries({ queryKey: outlineKey(ownerId) })
      throw error
    }
    await Promise.all([
      cache.invalidateQueries({ queryKey: outlineKey(ownerId) }),
      cache.invalidateQueries({ queryKey: ["notes", ownerId] }),
    ])
  }
  async function move(note: NoteNode, to: Location, undo = false) {
    if (busy.current || locationKey(note) === locationKey(to)) return
    busy.current = true
    setMoving(true)
    try {
      const { data } = await ContentService.move({
        path: { content_id: note.id },
        body: {
          ...locationOf(to),
          expected_location_version: note.location_version,
        },
      })
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["directory", ownerId] }),
        cache.invalidateQueries({ queryKey: ["notes", ownerId] }),
        cache.invalidateQueries({ queryKey: ["note", ownerId] }),
      ])
      reveal(to)
      const destination = tree.label(to)
      toast.success(
        undo
          ? t("placement.undone")
          : !to.space_id
            ? t("placement.removed")
            : destination
              ? t("placement.moved", { name: destination })
              : t("placement.done"),
        {
          id: `note-move-${ownerId}`,
          duration: 5500,
          action: undo
            ? undefined
            : {
                label: t("placement.undo"),
                onClick: () => void move(data, locationOf(note), true),
              },
        },
      )
    } catch (error) {
      toast.error(getApiErrorMessage(error, t("placement.failed")))
      void cache.invalidateQueries({ queryKey: ["directory", ownerId] })
      void cache.invalidateQueries({ queryKey: ["notes", ownerId] })
    } finally {
      busy.current = false
      setMoving(false)
    }
  }
  const drag = useNoteDrag(tree, move)
  const directoryOrder = useDirectoryOrder(ownerId, tree, reveal)
  return {
    ownerId,
    startSpace,
    startCategory,
    editorTitle,
    renameNote,
    startNoteRename: (note: NoteNode) => {
      const live = editorTitle.current
      const current =
        live?.id === note.id ? { ...note, title: live.title } : note
      setCreation({ kind: "note", current, href })
    },
    startRename: (current: SpaceDetail | CategoryDetail) =>
      setCreation({ kind: "rename", current, href }),
    removal,
    setRemoval,
    flushNote,
    renameId,
    setRenameId,
    creation,
    closeCreation: () => {
      if (isMobile && creation?.kind === "space" && creation.choose)
        setOpenMobile(false)
      setCreation((current) => (current === creation ? undefined : current))
    },
    tree,
    expanded,
    setExpanded,
    reveal,
    move,
    moving,
    drag,
    directoryOrder,
    target,
    setTarget,
    oldest,
    setOldest,
    activeId,
    records: recordsView(pathname, search, active?.space_id),
    setSavedDraft,
    draftLocation,
    relocateDraft: (location: Location) => {
      setRelocated({ href, location })
    },
    draftParent,
    draftSlot,
    setDraftSlot,
    setKeepDraftRow,
    loading: spaces.isPending || outline.isPending,
    failed: spaces.isError || outline.isError,
    refreshCollections: async () => {
      await Promise.all(
        ["notes", "directory", "trash"].map((key) =>
          cache.invalidateQueries({ queryKey: [key, ownerId] }),
        ),
      )
    },
    reload: () => cache.invalidateQueries({ queryKey: ["directory", ownerId] }),
  }
}

const Placement = createContext<ReturnType<typeof useController> | null>(null)
export function usePlacement() {
  const state = useContext(Placement)
  if (!state) throw new Error("PlacementProvider missing")
  return state
}
export function PlacementProvider({
  ownerId,
  children,
  showNavigation,
}: {
  showNavigation: () => void
  ownerId: string
  children: ReactNode
}) {
  const state = useController(ownerId, showNavigation)
  const ghost = state.drag.ghost ?? state.directoryOrder.ghost
  const { t } = useTranslation()
  return (
    <Placement value={state}>
      {children}
      {ghost && (
        <div
          className="placement-ghost"
          style={{ left: ghost.x + 10, top: ghost.y + 10 }}
        >
          {"title" in ghost.item
            ? ghost.item.title || t("note.untitled")
            : ghost.item.name}
        </div>
      )}
    </Placement>
  )
}
