import { useQuery } from "@tanstack/react-query"
import {
  Node,
  type NodeViewProps,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  useEditorState,
} from "@tiptap/react"
import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { AttachmentsService } from "@/client"
import useAuth from "@/hooks/useAuth"

export const NoteCallout = Node.create({
  name: "callout",
  group: "block",
  content: "block+",
  defining: true,
  parseHTML: () => [{ tag: "aside[data-note-callout]" }],
  renderHTML: () => [
    "aside",
    {
      "data-note-callout": "",
      class: "my-3 rounded-md border-s-4 border-primary/40 bg-muted px-4 py-2",
    },
    0,
  ],
})

function NoteOutline({ editor }: NodeViewProps) {
  const { t } = useTranslation()
  const headings = useEditorState({
    editor,
    selector: ({ editor }) => {
      const result: { pos: number; level: number; text: string }[] = []
      editor.state.doc.descendants((node, pos) => {
        if (node.type.name === "heading" && node.textContent.trim())
          result.push({
            pos,
            level: Number(node.attrs.level),
            text: node.textContent,
          })
      })
      return result
    },
  })
  return (
    <NodeViewWrapper
      contentEditable={false}
      className="my-3 rounded-lg border px-4 py-3"
    >
      <nav aria-label={t("note.blocks.outline")}>
        <p className="text-sm font-medium">{t("note.blocks.outline")}</p>
        {headings.length ? (
          <ol className="mt-1 space-y-1">
            {headings.map(({ pos, level, text }) => (
              <li
                key={pos}
                style={{
                  paddingInlineStart:
                    (Math.max(1, Math.min(level, 6)) - 1) * 12,
                }}
              >
                <button
                  type="button"
                  className="text-start text-sm text-muted-foreground hover:text-foreground hover:underline"
                  onClick={() => editor.commands.focus(pos + 1)}
                >
                  {text}
                </button>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-muted-foreground">
            {t("note.blocks.emptyOutline")}
          </p>
        )}
      </nav>
    </NodeViewWrapper>
  )
}

export const NoteToc = Node.create({
  name: "noteToc",
  group: "block",
  atom: true,
  parseHTML: () => [{ tag: "div[data-note-toc]" }],
  renderHTML: () => ["div", { "data-note-toc": "" }],
  addNodeView: () => ReactNodeViewRenderer(NoteOutline),
})

function PrivateNoteImage({ node }: NodeViewProps) {
  const { t } = useTranslation()
  const { user } = useAuth()
  const attachmentId = node.attrs.attachment_id as string | null
  const alt = typeof node.attrs.alt === "string" ? node.attrs.alt : ""
  const {
    data: blob,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["note-image", user?.id, attachmentId],
    enabled: !!user && !!attachmentId,
    queryFn: async ({ signal }) =>
      (
        await AttachmentsService.attachmentsDownload({
          path: { attachment_id: attachmentId! },
          signal,
        })
      ).data,
  })
  const [image, setImage] = useState<{ blob: Blob; url: string }>()
  useEffect(() => {
    if (!blob) return
    const url = URL.createObjectURL(blob)
    setImage({ blob, url })
    return () => URL.revokeObjectURL(url)
  }, [blob])

  return (
    <NodeViewWrapper contentEditable={false} className="my-3">
      {image && image.blob === blob ? (
        <img
          src={image.url}
          alt={alt}
          className="max-w-full rounded-md object-contain"
        />
      ) : isError || !attachmentId ? (
        <div className="text-sm text-muted-foreground">
          {t("note.blocks.imageUnavailable")}{" "}
          {attachmentId && (
            <button
              type="button"
              className="underline"
              onClick={() => void refetch()}
            >
              {t("note.retry")}
            </button>
          )}
        </div>
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          {t("note.loading")}
        </p>
      )}
    </NodeViewWrapper>
  )
}

export const NoteImage = Node.create({
  name: "image",
  group: "block",
  atom: true,
  draggable: true,
  addAttributes: () => ({
    attachment_id: {
      default: null,
      parseHTML: (element) => element.getAttribute("data-attachment-id"),
    },
    alt: { default: "", parseHTML: (element) => element.textContent ?? "" },
  }),
  parseHTML: () => [{ tag: "figure[data-attachment-id]" }],
  renderHTML: ({ node }) => [
    "figure",
    { "data-attachment-id": node.attrs.attachment_id },
    node.attrs.alt,
  ],
  addNodeView: () => ReactNodeViewRenderer(PrivateNoteImage),
})
