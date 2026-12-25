import type { Editor } from "@tiptap/react"
import { useRef } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { AttachmentsService } from "@/client"
import { getApiErrorCode } from "@/utils"

export function useNoteImageInsertion() {
  const { t } = useTranslation()
  const chooser = useRef<HTMLInputElement>(null)

  async function insert(
    editor: Editor,
    files: File[],
    position: number,
    requests = files.map(() => crypto.randomUUID()),
  ) {
    if (editor.isDestroyed || !editor.isEditable || !files.length) return
    let at = position
    const mapPosition = ({
      transaction,
    }: {
      transaction: import("@tiptap/pm/state").Transaction
    }) => {
      at = transaction.mapping.map(at)
    }
    editor.on("transaction", mapPosition)
    const pending = toast.loading(t("note.blocks.uploading"))
    try {
      const uploaded = await Promise.allSettled(
        files.map((file, index) =>
          AttachmentsService.attachmentsUpload({
            body: { file, request_id: requests[index] },
          }),
        ),
      )
      if (editor.isDestroyed) return
      const images = uploaded.flatMap((result) =>
        result.status === "fulfilled"
          ? [
              {
                type: "image",
                attrs: {
                  attachment_id: result.value.data.id,
                  alt: result.value.data.original_name,
                },
              },
            ]
          : [],
      )
      if (images.length) editor.commands.insertContentAt(at, images)
      const failures = uploaded.flatMap((result, index) =>
        result.status === "rejected" ? [{ index, error: result.reason }] : [],
      )
      if (failures.length) {
        const code = getApiErrorCode(failures[0]?.error)
        const invalid =
          code === "unsupported_media_type" || code === "payload_too_large"
        toast.error(
          t(invalid ? "note.blocks.invalidImage" : "note.blocks.uploadFailed"),
          {
            action: invalid
              ? undefined
              : {
                  label: t("note.retry"),
                  onClick: () =>
                    void insert(
                      editor,
                      failures.map(({ index }) => files[index]!),
                      editor.state.selection.from,
                      failures.map(({ index }) => requests[index]!),
                    ),
                },
          },
        )
      }
    } finally {
      toast.dismiss(pending)
      editor.off("transaction", mapPosition)
    }
  }

  return { chooser, insert }
}
