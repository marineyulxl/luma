import * as Menu from "@radix-ui/react-context-menu"
import { closeHistory } from "@tiptap/pm/history"
import type { NodeViewProps } from "@tiptap/react"
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Check,
  Copy,
  Download,
  ImageIcon,
  Maximize2,
  Replace,
  TextCursorInput,
  Trash2,
} from "lucide-react"
import { type ReactElement, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { toggleImageLayout } from "./imageLayout"
import { uploadImage } from "./useNoteImageInsertion"

export type ImageProps = Pick<NodeViewProps, "editor" | "getPos"> & {
  src: string
  blob: Blob
  attachmentId: string | null
  alt: string
  inline: boolean
  align: string
}

const item =
  "flex cursor-default select-none items-center gap-2 rounded-md px-2.5 py-2 text-sm outline-none data-highlighted:bg-accent data-highlighted:text-accent-foreground [&_svg]:size-4"
const separator = "mx-1 my-1 h-px bg-border"

// Clipboard image support is most portable with PNG, including for JPEG/WebP.
async function asPng(blob: Blob) {
  if (blob.type === "image/png") return blob
  const bitmap = await createImageBitmap(blob)
  try {
    const canvas = document.createElement("canvas")
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const context = canvas.getContext("2d")
    if (!context) throw new Error("Canvas unavailable")
    context.drawImage(bitmap, 0, 0)
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((png) => (png ? resolve(png) : reject()), "image/png")
    })
  } finally {
    bitmap.close()
  }
}

export function NoteImageMenu({
  editor,
  getPos,
  src,
  blob,
  attachmentId,
  alt,
  inline,
  align,
  children,
}: ImageProps & { children: ReactElement }) {
  const { t } = useTranslation()
  const input = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState(false)
  const pending = useRef(false)

  async function copy() {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({ "image/png": asPng(blob) }),
      ])
      toast.success(t("note.imageMenu.copied"))
    } catch {
      toast.error(t("note.imageMenu.copyFailed"))
    }
  }

  function download() {
    const link = document.createElement("a")
    link.href = src
    const name = alt
      .replace(/[\\/:*?"<>|\r\n]/g, "-")
      .replace(/\.(png|jpe?g|webp)$/i, "")
      .slice(0, 100)
    const ext =
      blob.type === "image/webp"
        ? "webp"
        : blob.type === "image/jpeg"
          ? "jpg"
          : "png"
    link.download = `${name || "image"}.${ext}`
    link.click()
  }

  function change(
    action: "layout" | "remove" | "align" | "replace",
    attrs: Record<string, string> = {},
  ) {
    if (editor.isDestroyed || !editor.isEditable) return
    const pos = getPos()
    if (pos === undefined) return
    const { doc, tr } = editor.state
    const node = doc.nodeAt(pos)
    // Uploads may finish after the original image was removed or replaced.
    if (
      !node ||
      node.type.name !== (inline ? "inlineImage" : "image") ||
      node.attrs.attachment_id !== attachmentId
    )
      return
    if (action === "layout") {
      if (!toggleImageLayout(editor, pos))
        toast.error(t("note.imageMenu.unsupported"))
      else editor.view.focus()
      return
    }
    if (action === "remove") tr.delete(pos, pos + node.nodeSize)
    else tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...attrs })
    editor.view.dispatch(closeHistory(tr))
    if (action !== "replace") editor.view.focus()
  }

  async function replace(file: File) {
    if (pending.current) return
    pending.current = true
    const id = toast.loading(t("note.blocks.uploading"))
    try {
      const result = await uploadImage(editor, file, crypto.randomUUID())
      if (result.attachment) {
        change("replace", {
          attachment_id: result.attachment.id,
          alt: result.attachment.original_name,
        })
      } else if (result.problem || result.retry) {
        toast.error(
          t(
            result.problem
              ? `note.blocks.${result.problem}`
              : "note.blocks.uploadFailed",
          ),
        )
      }
    } finally {
      toast.dismiss(id)
      pending.current = false
    }
  }

  return (
    <>
      <Menu.Root modal={false}>
        <Menu.Trigger
          asChild
          onDoubleClick={(event) => {
            if (event.target instanceof HTMLImageElement) {
              event.preventDefault()
              setPreview(true)
            }
          }}
        >
          {children}
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content
            aria-label={t("note.imageMenu.name")}
            collisionPadding={8}
            className="z-[60] max-h-[var(--radix-context-menu-content-available-height)] min-w-44 overflow-y-auto rounded-xl border bg-popover p-1 text-popover-foreground shadow-lg"
          >
            <Menu.Item className={item} onSelect={() => setPreview(true)}>
              <Maximize2 />
              {t("note.imageMenu.preview")}
            </Menu.Item>
            <Menu.Item className={item} onSelect={copy}>
              <Copy />
              {t("note.imageMenu.copy")}
            </Menu.Item>
            <Menu.Item className={item} onSelect={download}>
              <Download />
              {t("note.imageMenu.download")}
            </Menu.Item>
            {editor.isEditable && (
              <>
                <Menu.Separator className={separator} />
                <Menu.Item className={item} onSelect={() => change("layout")}>
                  {inline ? <ImageIcon /> : <TextCursorInput />}
                  {t(inline ? "note.imageMenu.block" : "note.imageMenu.inline")}
                </Menu.Item>
                {!inline && (
                  <Menu.RadioGroup
                    value={align}
                    onValueChange={(value) => change("align", { align: value })}
                  >
                    {(
                      [
                        ["left", AlignLeft],
                        ["center", AlignCenter],
                        ["right", AlignRight],
                      ] as const
                    ).map(([key, Icon]) => (
                      <Menu.RadioItem key={key} value={key} className={item}>
                        <Icon />
                        {t(`note.imageMenu.${key}`)}
                        <Menu.ItemIndicator className="ms-auto text-primary">
                          <Check />
                        </Menu.ItemIndicator>
                      </Menu.RadioItem>
                    ))}
                  </Menu.RadioGroup>
                )}
                <Menu.Separator className={separator} />
                <Menu.Item
                  className={item}
                  onSelect={() => input.current?.click()}
                >
                  <Replace />
                  {t("note.imageMenu.replace")}
                </Menu.Item>
                <Menu.Item
                  className={`${item} text-destructive data-highlighted:text-destructive`}
                  onSelect={() => change("remove")}
                >
                  <Trash2 />
                  {t("note.imageMenu.remove")}
                </Menu.Item>
              </>
            )}
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>
      {editor.isEditable && (
        <input
          hidden
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          aria-label={t("note.imageMenu.replace")}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ""
            if (file) void replace(file)
          }}
        />
      )}
      {preview && (
        <Dialog open onOpenChange={setPreview}>
          <DialogContent
            aria-describedby={undefined}
            className="w-fit max-w-[95vw] p-2 pt-12 sm:max-w-[95vw]"
          >
            <DialogTitle className="sr-only">
              {t("note.imageMenu.preview")}
            </DialogTitle>
            <img
              src={src}
              alt={alt}
              className="max-h-[80dvh] max-w-[90vw] object-contain"
            />
          </DialogContent>
        </Dialog>
      )}
    </>
  )
}
