// Shared by local file import and explicit browser captures. Build a new tree,
// copying no source attributes, resource URLs, event handlers or external CSS.
const tags = new Set(
  "article section main div span p h1 h2 h3 h4 h5 h6 strong b em i u s del sub sup mark small pre code kbd blockquote ul ol li dl dt dd table caption thead tbody tfoot tr th td br hr figure figcaption".split(
    " ",
  ),
)
const properties =
  "color background-color font-weight font-size font-style line-height text-align text-decoration-line white-space display flex-direction flex-wrap flex-grow flex-basis align-items justify-content gap padding margin border border-radius width max-width height min-height grid-template-columns list-style-type vertical-align".split(
    " ",
  )
const safe =
  /^(?:[a-zA-Z0-9#.,% +/-]|(?:rgb|rgba|hsl|hsla)\([0-9.,% /]+\)){1,150}$/
const ignored =
  "script,style,title,link,base,meta,iframe,frame,embed,object,form,button,textarea,select,template,noscript,canvas,audio,video,svg,math,[hidden],[inert],[aria-hidden=true]"
const defaults = new Set([
  "normal",
  "none",
  "auto",
  "start",
  "0px",
  "0",
  "0px 0px",
  "400",
  "rgba(0, 0, 0, 0)",
  "baseline",
  "stretch",
  "nowrap",
  "row",
  "0px none rgb(0, 0, 0)",
])

type Options = {
  excluded?: string
  range?: Range
  preview?: string
  rules?: CSSStyleRule[]
}

export function snapshot(nodes: Node[], options: Options = {}) {
  const { range, preview, excluded, rules } = options
  const live = preview !== undefined
  const output = document.createElement("div")
  let count = 0,
    cursor = 0
  function copy(node: Node, parent: HTMLElement, depth: number) {
    if (range && !range.intersectsNode(node)) return
    if (depth > 55 || ++count > 15000) throw new RangeError()
    if (node.nodeType === Node.TEXT_NODE) {
      const value = (node.textContent ?? "").slice(
        node === range?.startContainer ? range.startOffset : 0,
        node === range?.endContainer ? range.endOffset : undefined,
      )
      if (live && value.trim()) {
        const at = preview.indexOf(value.trim(), cursor)
        if (at < 0) return
        cursor = at + value.trim().length
      }
      parent.append(document.createTextNode(value))
      return
    }
    if (!(node instanceof HTMLElement)) return
    if (node.matches('input[type="checkbox"],[role="checkbox"]')) {
      if (!node.closest("[hidden],[inert],[aria-hidden=true]"))
        parent.append(
          node.matches(":checked,[aria-checked=true]") ? "☑ " : "☐ ",
        )
      return
    }
    if (
      node.matches(ignored) ||
      node.matches("input") ||
      (excluded && node.matches(excluded))
    )
      return
    if (node.localName === "img") {
      if (!live && node.getAttribute("alt"))
        parent.append(node.getAttribute("alt") ?? "")
      return
    }
    const tag = tags.has(node.localName)
      ? node.localName
      : node.localName === "a"
        ? "span"
        : "div"
    const el = document.createElement(tag)
    const style = live ? getComputedStyle(node) : node.style
    if (
      style.display === "none" ||
      style.visibility === "hidden" ||
      style.opacity === "0"
    )
      return
    function apply(css: CSSStyleDeclaration) {
      for (const prop of properties) {
        const value = css.getPropertyValue(prop).trim()
        if (
          !value ||
          !safe.test(value) ||
          /[-+]?\d{5,}|-\d|!|inherit|revert/i.test(value)
        )
          continue
        if (live) {
          if (
            defaults.has(value) ||
            value.startsWith("0px none") ||
            prop === "height" ||
            prop === "width" ||
            prop === "min-height" ||
            prop === "max-width" ||
            prop === "grid-template-columns"
          )
            continue
          if (
            prop === "display" &&
            !["flex", "inline-flex", "grid"].includes(value)
          )
            continue
          if (
            [
              "color",
              "font-size",
              "font-weight",
              "line-height",
              "white-space",
              "text-align",
            ].includes(prop) &&
            node.parentElement &&
            getComputedStyle(node.parentElement).getPropertyValue(prop) ===
              value
          )
            continue
        }
        el.style.setProperty(prop, value)
      }
    }
    for (const rule of rules ?? [])
      if (node.matches(rule.selectorText)) apply(rule.style)
    apply(style)
    if (el.style.display === "none") return
    if (
      live &&
      node.parentElement &&
      getComputedStyle(node.parentElement).display.includes("flex")
    ) {
      const width = node.getBoundingClientRect().width,
        total = node.parentElement.getBoundingClientRect().width
      if (
        total > 0 &&
        width > 0 &&
        style.backgroundColor !== "rgba(0, 0, 0, 0)"
      ) {
        el.style.width =
          width < 18
            ? `${Math.round(width)}px`
            : `${Math.round((width / total) * 1000) / 10}%`
        if (!node.textContent?.trim())
          el.style.height = `${Math.min(64, Math.round(node.getBoundingClientRect().height))}px`
      }
    }
    if (live && style.display === "grid") el.style.display = "block"
    for (const child of node.childNodes) copy(child, el, depth + 1)
    // Serialize only supported properties, even if CSSOM merges them into shorthand.
    const values = properties.flatMap((key) => {
      const value = el.style.getPropertyValue(key)
      return value && safe.test(value) ? [`${key}:${value}`] : []
    })
    if (values.length) el.setAttribute("style", values.join(";"))
    else el.removeAttribute("style")
    parent.append(el)
  }
  for (const node of nodes) copy(node, output, 0)
  return output
}

export function captureHtml(
  nodes: Node[],
  preview: string,
  excluded: string,
  range?: Range,
) {
  try {
    const result = snapshot(nodes, { preview, excluded, range })
    const html = result.innerHTML
    if (result.textContent?.trim() && html.length <= 500000) return html
  } catch {
    /* Keep the existing text/layout fallback for very large snapshots. */
  }
  return undefined
}

export function importHtml(source: string) {
  const template = document.createElement("template")
  // The template document is inert, including images and custom elements.
  template.innerHTML = source
  const root = template.content
  const rules: CSSStyleRule[] = []
  for (const style of root.querySelectorAll("style")) {
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(style.textContent ?? "")
    for (const rule of sheet.cssRules) {
      if (
        rule instanceof CSSStyleRule &&
        /^[a-zA-Z0-9_.# -]{1,96}$/.test(rule.selectorText) &&
        rules.length < 150
      ) {
        try {
          template.matches(rule.selectorText)
          rules.push(rule)
        } catch {
          /* Ignore invalid selectors. */
        }
      }
    }
  }
  const body = snapshot(Array.from(root.childNodes), { rules })
  if (!body.textContent?.trim()) throw new RangeError()
  return { body, title: root.querySelector("title,h1")?.textContent?.trim() }
}
