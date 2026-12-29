import { Marked, type Token } from "marked"
import { memo, type ReactNode } from "react"

const parser = new Marked()
// Only build React elements. Keep embedded HTML and remote media inert.
function render(tokens: Token[]): ReactNode {
  let offset = 0
  return tokens.map((token) => {
    const key = offset
    offset += token.raw.length
    const inner = () =>
      "tokens" in token && token.tokens?.length
        ? render(token.tokens)
        : "text" in token
          ? token.text
          : token.raw
    switch (token.type) {
      case "space":
        return null
      case "br":
        return <br key={key} />
      case "hr":
        return <hr key={key} />
      case "code":
        return (
          <pre
            key={key}
            className="overflow-x-auto rounded-lg bg-foreground/5 p-3 text-sm"
          >
            <code>{token.text}</code>
          </pre>
        )
      case "codespan":
        return (
          <code key={key} className="rounded bg-foreground/10 px-1">
            {token.text}
          </code>
        )
      case "strong":
        return <strong key={key}>{inner()}</strong>
      case "em":
        return <em key={key}>{inner()}</em>
      case "del":
        return <del key={key}>{inner()}</del>
      case "heading":
        return (
          <h3 key={key} className="font-semibold">
            {inner()}
          </h3>
        )
      case "blockquote":
        return (
          <blockquote key={key} className="border-s-2 ps-3">
            {inner()}
          </blockquote>
        )
      case "list": {
        const List = token.ordered ? "ol" : "ul"
        return (
          <List key={key} className="ps-6 list-disc [&:is(ol)]:list-decimal">
            {render(token.items)}
          </List>
        )
      }
      case "list_item":
        return <li key={key}>{inner()}</li>
      case "paragraph":
        return <p key={key}>{inner()}</p>
      case "text":
        return token.tokens?.length ? (
          <span key={key}>{inner()}</span>
        ) : (
          token.raw
        )
      default:
        return token.raw
    }
  })
}
export const MessageText = memo(function MessageText({
  text,
}: {
  text: string
}) {
  let content: ReactNode
  try {
    content = render(parser.lexer(text))
  } catch {
    content = text
  }
  return (
    <div className="space-y-3 whitespace-pre-wrap text-sm leading-7 [overflow-wrap:anywhere] [&_pre]:whitespace-pre">
      {content}
    </div>
  )
})
