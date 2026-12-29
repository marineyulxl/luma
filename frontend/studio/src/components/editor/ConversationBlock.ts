import { Node } from "@tiptap/core"
import { renderLayout } from "../conversationLayout"

export const ConversationBlock = Node.create({
  name: "conversationLayout",
  group: "block",
  content: "text*",
  marks: "",
  atom: true,
  isolating: true,
  addAttributes() {
    return { layout: { default: [], rendered: false } }
  },
  renderHTML({ node }) {
    const dom = renderLayout(node.textContent, node.attrs.layout)
    dom.contentEditable = "false"
    return dom
  },
})
