import { memo, useLayoutEffect, useRef } from "react"
import { importHtml } from "../../../shared/htmlSnapshot"

const styleText = `
:host{display:block;overflow:auto;contain:content;isolation:isolate;background:white;color:#202327;border-radius:10px}
article,section,div,main,span{box-sizing:border-box}
div{line-height:1.65;font-family:system-ui,sans-serif;overflow-wrap:anywhere}
p{margin:.7em 0} h1,h2,h3,h4{margin:1em 0 .55em;line-height:1.4}
h1{font-size:1.5em} h2{font-size:1.25em} h3{font-size:1.12em}
table{border-collapse:collapse;width:100%}td,th{padding:8px;border:1px solid #ddd;text-align:left}
blockquote{border-left:3px solid #ccc;padding-left:12px;margin-inline:0}
pre{overflow:auto;background:#f6f7f8;padding:12px;border-radius:8px}
`
export const HtmlSnapshot = memo(function HtmlSnapshot({
  html,
}: {
  html: string
}) {
  const host = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = host.current
    if (!el) return
    const shadow = el.shadowRoot ?? el.attachShadow({ mode: "open" })
    const style = document.createElement("style")
    style.textContent = styleText
    try {
      const { body } = importHtml(html)
      shadow.replaceChildren(style, body)
    } catch {
      shadow.textContent = html
    }
  }, [html])
  return (
    <div data-testid="html-snapshot" ref={host} className="p-4 text-[15px]" />
  )
})
