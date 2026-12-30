import type { Editor, JSONContent } from "@tiptap/react"
import type { TFunction } from "i18next"
import { toast } from "sonner"
import { OrganizationService as api } from "@/client"
import { getApiErrorMessage } from "@/utils"

async function names(id: string) {
  const ids = (await api.noteTags({ path: { content_id: id } })).data
  const tags: string[] = []
  let cursor = 0
  while (tags.length < ids.length) {
    const { data } = await api.tagsList({ query: { cursor, limit: 100 } })
    for (const tag of data.items) if (ids.includes(tag.id)) tags.push(tag.name)
    if (!data.next_cursor) break
    cursor = Number(data.next_cursor)
  }
  return tags
}

export async function exportMarkdown(
  editor: Editor,
  title: string,
  location: string,
  id: string,
  t: TFunction,
) {
  let limited = false
  function convert(node: JSONContent): JSONContent {
    const content = node.content?.map(convert)
    switch (node.type) {
      case "conversationLayout":
        limited = true
        return { type: "paragraph", content }
      case "inlineImage":
        limited = true
        return {
          type: "text",
          text: `[${node.attrs?.alt || t("library.image")}]`,
        }
      case "noteToc":
      case "image":
        limited = true
        return {
          type: "paragraph",
          content: [
            {
              type: "text",
              text:
                "[" +
                (node.type === "noteToc"
                  ? t("library.toc")
                  : node.attrs?.alt || t("library.image")) +
                "]",
            },
          ],
        }
      case "details":
      case "detailsContent":
      case "callout":
        limited = true
        return { type: "blockquote", content }
      case "detailsSummary":
        return { type: "paragraph", content }
      default:
        if (node.marks?.some((mark) => mark.type === "underline"))
          limited = true
        return { ...node, content }
    }
  }
  try {
    if (!editor.markdown) throw new Error(t("library.unavailable"))
    const body = editor.markdown.serialize(convert(editor.getJSON()))
    const tags = await names(id)
    const meta = [
      "---",
      `title: ${JSON.stringify(title)}`,
      `location: ${JSON.stringify(location)}`,
      `tags: ${JSON.stringify(tags)}`,
      "---",
    ]
    const text = [
      ...meta,
      "",
      ...(title ? [`# ${title.replace(/[\r\n]+/g, " ")}`, ""] : []),
      body,
      "",
    ].join("\n")
    const url = URL.createObjectURL(
      new Blob([text], { type: "text/markdown;charset=utf-8" }),
    )
    const anchor = document.createElement("a")
    anchor.href = url
    anchor.download = `${(title.trim() || t("note.untitled"))
      .replace(/[\\/:*?"<>|\r\n]/g, "-")
      .slice(0, 75)}.md`
    anchor.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 30000)
    if (limited) toast.info(t("library.limited"))
  } catch (error) {
    toast.error(getApiErrorMessage(error))
  }
}
