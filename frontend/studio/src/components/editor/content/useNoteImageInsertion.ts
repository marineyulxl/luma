import type { Editor } from "@tiptap/react"
import { useRef } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { AttachmentsService } from "@/client"
import { getApiErrorCode } from "@/utils"
import { insertImageFragment, readWebImage } from "./clipboardImages"

export async function uploadImage(
  editor: Editor,
  source: File | string,
  requestId: string,
) {
  let file: File
  try {
    file = typeof source === "string" ? await readWebImage(source) : source
  } catch (error) {
    return {
      problem: error instanceof RangeError ? "invalidImage" : "webImageFailed",
    } as const
  }
  if (editor.isDestroyed || !editor.isEditable) return {}
  try {
    const { data } = await AttachmentsService.attachmentsUpload({
      body: { file, request_id: requestId },
    })
    return { attachment: data }
  } catch (error) {
    const code = getApiErrorCode(error)
    if (code === "unsupported_media_type" || code === "payload_too_large") {
      return { problem: "invalidImage" } as const
    }
    return { retry: { file, requestId } }
  }
}

export function useNoteImageInsertion() {
  const { t } = useTranslation()
  const chooser = useRef<HTMLInputElement>(null)

  async function insert(
    editor: Editor,
    sources: (File | string)[],
    position: number,
    fragment?: DocumentFragment,
    requests: string[] = sources.map(() => crypto.randomUUID()),
  ) {
    if (editor.isDestroyed || !editor.isEditable || !sources.length) return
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
      const results = await Promise.all(
        sources.map((source, index) =>
          uploadImage(editor, source, requests[index]),
        ),
      )
      if (editor.isDestroyed || !editor.isEditable) return
      const attachments = results.map((result) => result.attachment)
      if (fragment) {
        insertImageFragment(editor, at, fragment, attachments)
      } else {
        const cursor = editor.state.doc.resolve(at)
        const inline =
          !cursor.parent.type.spec.code &&
          (attachments.filter(Boolean).length > 1 ||
            cursor.nodeBefore?.type.name === "inlineImage" ||
            cursor.nodeAfter?.type.name === "inlineImage")
        const images = attachments.flatMap((attachment) =>
          attachment
            ? [
                {
                  type: inline ? "inlineImage" : "image",
                  attrs: {
                    attachment_id: attachment.id,
                    alt: attachment.original_name,
                  },
                },
              ]
            : [],
        )
        if (images.length) editor.commands.insertContentAt(at, images)
      }
      const problems = new Set(results.map((result) => result.problem))
      for (const problem of problems) {
        if (problem) toast.error(t(`note.blocks.${problem}`))
      }
      const failures = results.flatMap((result) => result.retry ?? [])
      if (failures.length) {
        toast.error(t("note.blocks.uploadFailed"), {
          action: {
            label: t("note.retry"),
            onClick: () => {
              if (editor.isDestroyed) return
              void insert(
                editor,
                failures.map(({ file }) => file),
                editor.state.selection.from,
                undefined,
                failures.map(({ requestId }) => requestId),
              )
            },
          },
        })
      }
    } finally {
      toast.dismiss(pending)
      editor.off("transaction", mapPosition)
    }
  }

  return { chooser, insert }
}
