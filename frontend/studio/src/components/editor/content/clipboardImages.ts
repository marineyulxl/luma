import { DOMParser } from "@tiptap/pm/model"
import type { Editor } from "@tiptap/react"

const maxImageBytes = 5 * 1024 * 1024

export function clipboardImages(clipboard: DataTransfer, html: string) {
  const files = Array.from(clipboard.files).filter((file) =>
    file.type.startsWith("image/"),
  )
  if (!files.length) {
    for (const item of clipboard.items) {
      if (!item.type.startsWith("image/")) continue
      const file = item.getAsFile()
      if (file) files.push(file)
    }
  }
  if (!/<img\b/i.test(html)) return { sources: files }

  // Template contents stay inert while we inspect the pasted markup.
  const template = document.createElement("template")
  template.innerHTML = html
  const fragment = template.content
  const images = Array.from(fragment.querySelectorAll("img"))
  if (!images.length || files.length > images.length) return { sources: files }
  const sources = images.map(
    (image, index) => files[index] ?? image.getAttribute("src")?.trim() ?? "",
  )
  return {
    sources,
    fragment: fragment.textContent?.trim() ? fragment : undefined,
  }
}

export async function readWebImage(src: string) {
  if (!/^(https?:\/\/|data:image\/)/i.test(src))
    throw new Error("Unsupported image source")
  const response = await fetch(src, {
    credentials: "omit",
    referrerPolicy: "no-referrer",
    signal: AbortSignal.timeout(15000),
  })
  const type = response.headers.get("content-type")?.split(";")[0].toLowerCase()
  if (!response.ok || !response.body || !type?.startsWith("image/")) {
    await response.body?.cancel()
    throw new Error("Image unavailable")
  }
  const reader = response.body.getReader()
  const chunks: BlobPart[] = []
  let size = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > maxImageBytes) {
      await reader.cancel()
      throw new RangeError("Image exceeds 5 MiB")
    }
    chunks.push(value)
  }
  return new File(chunks, `image.${type.slice(6)}`, { type })
}

export function insertImageFragment(
  editor: Editor,
  at: number,
  fragment: DocumentFragment,
  attachments: ({ id: string; original_name: string } | undefined)[],
) {
  fragment.querySelectorAll("img").forEach((image, index) => {
    const attachment = attachments[index]
    if (!attachment) {
      image.remove()
      return
    }
    const figure = document.createElement("figure")
    figure.dataset.attachmentId = attachment.id
    figure.textContent = image.alt || attachment.original_name
    image.replaceWith(figure)
  })
  const { state, view } = editor
  const slice = DOMParser.fromSchema(state.schema).parseSlice(fragment, {
    context: state.doc.resolve(at),
  })
  view.dispatch(state.tr.replaceRange(at, at, slice).setMeta("paste", true))
}
