import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useNavigate, useParams, useRouterState } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import {
  ContentService,
  type FolderDetail,
  type NoteNode,
  OrganizationService,
} from "@/client"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { readLastStudioPage, rememberStudioPage } from "@/lib/lastStudioPage"
import { getApiErrorMessage } from "@/utils"
import { usePlacement } from "./PlacementProvider"

class UnsavedNoteError extends Error {}

export type Removal =
  | { kind: "directory"; item: FolderDetail }
  | { kind: "note" | "purge"; item: NoteNode }

function parentOf(target: Removal) {
  if (target.kind === "note")
    return {
      folder: target.item.folder_id ?? undefined,

      parent: target.item.parent_note_id ?? undefined,
    }
  if (target.kind === "directory")
    return {
      folder: target.item.parent_id ?? undefined,
    }
  return {}
}

export function RemovalDialog() {
  const { removal, setRemoval } = usePlacement()
  if (!removal) return null
  return <ConfirmRemoval target={removal} close={() => setRemoval(undefined)} />
}

function ConfirmRemoval({
  target,
  close,
}: {
  target: Removal
  close: () => void
}) {
  const { t } = useTranslation()
  const { ownerId, activeId, draftLocation, flushNote, refreshCollections } =
    usePlacement()
  const cache = useQueryClient()
  const navigate = useNavigate()
  const { folderId } = useParams({ strict: false })
  const path = useRouterState({ select: (s) => s.location.pathname })
  const id = target.item.id
  const name =
    target.kind === "directory"
      ? target.item.name
      : target.item.title.trim() || t("note.untitled")
  const current =
    target.kind === "note"
      ? id === activeId
      : target.kind === "directory" && folderId === id
  const containsDraft =
    path === "/" &&
    !activeId &&
    target.kind !== "purge" &&
    (target.kind === "note"
      ? draftLocation.parent_note_id === id
      : draftLocation.folder_id === id)
  const remove = useMutation({
    mutationFn: async () => {
      const needsFlush = containsDraft || (current && target.kind === "note")
      const snapshot = needsFlush ? await flushNote.current?.() : undefined
      if (needsFlush && !snapshot) throw new UnsavedNoteError()
      if (target.kind === "directory") {
        const query = { expected_updated_at: target.item.updated_at }
        await OrganizationService.foldersDelete({
          path: { folder_id: id },
          query,
        })
      } else if (target.kind === "purge") {
        await ContentService.purge({
          path: { content_id: id },
          query: { expected_version: target.item.version },
        })
      } else {
        if (current && snapshot?.note?.id !== id) throw new UnsavedNoteError()
        const version =
          snapshot?.note?.id === id
            ? snapshot.note.version
            : target.item.version
        await ContentService.discard({
          path: { content_id: id },
          query: { expected_version: version },
        })
      }
      return { relocateDraft: containsDraft && snapshot?.note === null }
    },
    onSuccess: async ({ relocateDraft }) => {
      const last = readLastStudioPage(ownerId)
      if (last && ("note" in last ? last.note : last.folder) === id)
        rememberStudioPage(ownerId)
      if (relocateDraft) {
        await navigate({
          to: "/",
          replace: true,
          search: { ...parentOf(target), draft: crypto.randomUUID() },
        })
      } else if (current) {
        const parentId =
          target.kind === "directory" ? target.item.parent_id : null
        await navigate(
          parentId
            ? {
                to: "/f/$folderId",
                params: { folderId: parentId },
                replace: true,
              }
            : { to: "/records", replace: true },
        )
      }
      if (target.kind !== "directory")
        cache.removeQueries({ queryKey: ["note", ownerId, id] })
      toast.success(
        t(target.kind === "note" ? "trash.discarded" : "trash.deleted"),
      )
      close()
    },
    onSettled: refreshCollections,
  })
  const action = t(
    target.kind === "note"
      ? "trash.discard"
      : target.kind === "purge"
        ? "trash.purge"
        : "trash.delete",
  )
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v && !remove.isPending) close()
      }}
    >
      <DialogContent showCloseButton={false} className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="break-words leading-snug">
            {t(
              target.kind === "note" ? "trash.confirmDiscard" : "trash.confirm",
              { action, name },
            )}
          </DialogTitle>
          <DialogDescription>
            {t(
              target.kind === "note"
                ? "trash.discardHint"
                : target.kind === "purge"
                  ? "trash.purgeHint"
                  : "trash.directoryHint",
            )}
          </DialogDescription>
        </DialogHeader>
        {remove.isError && (
          <p role="alert" className="text-sm text-destructive">
            {remove.error instanceof UnsavedNoteError
              ? t("trash.unsaved")
              : getApiErrorMessage(remove.error)}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" disabled={remove.isPending} onClick={close}>
            {t("folders.cancel")}
          </Button>
          <Button
            variant="destructive"
            disabled={remove.isPending}
            onClick={() => remove.mutate()}
          >
            {action}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
