import { queryOptions, useQuery } from "@tanstack/react-query"
import {
  Node,
  type NodeViewProps,
  NodeViewWrapper,
  ReactNodeViewRenderer,
} from "@tiptap/react"
import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { AttachmentsService } from "@/client"
import useAuth from "@/hooks/useAuth"
import { ResizableNoteImage } from "./ResizableNoteImage"
import { useNoteHeadings } from "./useNoteHeadings"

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
  const { headings, read } = useNoteHeadings(editor)
  return (
    <NodeViewWrapper
      contentEditable={false}
      className="my-3 rounded-lg border px-4 py-3"
    >
      <nav aria-label={t("note.blocks.outline")}>
        <p className="text-sm font-medium">{t("note.blocks.outline")}</p>
        {headings.length ? (
          <ol className="mt-1 space-y-1">
            {headings.map(({ index, level, text }) => (
              <li
                key={index}
                style={{
                  paddingInlineStart:
                    (Math.max(1, Math.min(level, 6)) - 1) * 12,
                }}
              >
                <button
                  type="button"
                  className="text-start text-sm text-muted-foreground hover:text-foreground hover:underline"
                  onClick={() =>
                    editor.commands.focus(read().positions[index] + 1)
                  }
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

function imageWidth(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0
    ? value
    : null
}

// The cache retains queryFn after unmount. Keep it out of the node view's
// closure so cached images cannot hold updateAttributes and the entire editor.
function noteImageOptions(
  ownerId: string | undefined,
  attachmentId: string | null,
) {
  return queryOptions({
    queryKey: ["note-image", ownerId, attachmentId],
    enabled: !!ownerId && !!attachmentId,
    queryFn: async ({ signal }) =>
      (
        await AttachmentsService.attachmentsDownload({
          path: { attachment_id: attachmentId! },
          signal,
        })
      ).data,
  })
}

function PrivateNoteImage({
  node,
  editor,
  selected,
  getPos,
  updateAttributes,
}: NodeViewProps) {
  const { t } = useTranslation()
  const { user } = useAuth()
  const attachmentId = node.attrs.attachment_id as string | null
  const alt = typeof node.attrs.alt === "string" ? node.attrs.alt : ""
  const {
    data: blob,
    isError,
    refetch,
  } = useQuery(noteImageOptions(user?.id, attachmentId))
  const [image, setImage] = useState<{ blob: Blob; url: string }>()
  useEffect(() => {
    if (!blob) return
    const url = URL.createObjectURL(blob)
    setImage({ blob, url })
    return () => URL.revokeObjectURL(url)
  }, [blob])

  return (
    <NodeViewWrapper
      as={node.isInline ? "span" : "div"}
      contentEditable={false}
      className={node.isInline ? "inline" : "my-3 flex"}
      style={
        node.isInline
          ? undefined
          : {
              justifyContent:
                node.attrs.align === "right"
                  ? "flex-end"
                  : node.attrs.align === "center"
                    ? "center"
                    : "flex-start",
            }
      }
    >
      {image && image.blob === blob ? (
        <ResizableNoteImage
          src={image.url}
          blob={image.blob}
          attachmentId={attachmentId}
          editor={editor}
          getPos={getPos}
          inline={node.isInline}
          align={node.attrs.align}
          alt={alt}
          width={imageWidth(node.attrs.width)}
          selected={selected}
          onResize={
            editor.isEditable
              ? (width) => updateAttributes({ width })
              : undefined
          }
        />
      ) : isError || !attachmentId ? (
        <span className="text-sm text-muted-foreground">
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
        </span>
      ) : (
        <span role="status" className="text-sm text-muted-foreground">
          {t("note.loading")}
        </span>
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
    align: {
      default: "left",
      parseHTML: (element) => element.dataset.align ?? "left",
    },
    width: {
      default: null,
      parseHTML: (element) =>
        imageWidth(Number(element.getAttribute("data-width"))),
    },
  }),
  parseHTML: () => [{ tag: "figure[data-attachment-id]" }],
  renderHTML: ({ node }) => [
    node.isInline ? "span" : "figure",
    {
      "data-attachment-id": node.attrs.attachment_id,
      "data-align": node.attrs.align,
      "data-width": imageWidth(node.attrs.width),
    },
    node.attrs.alt,
  ],
  addNodeView: () => ReactNodeViewRenderer(PrivateNoteImage),
})

export const InlineNoteImage = NoteImage.extend({
  name: "inlineImage",
  inline: true,
  group: "inline",
  parseHTML: () => [{ tag: "span[data-attachment-id]" }],
})
