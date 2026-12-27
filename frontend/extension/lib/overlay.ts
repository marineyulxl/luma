import { allChecked, allowed, defaults, type Item } from "./chat"

export function overlay(
  rows: { el: HTMLElement; item: Item }[],
  send: (message: object) => void,
) {
  const items = rows.map((r) => r.item)
  const host = document.createElement("div")
  const shadow = host.attachShadow({ mode: "closed" })
  const style = document.createElement("style")
  style.textContent = `
 :host{all:initial;position:fixed;inset:0;pointer-events:none;z-index:2147483646;font:14px system-ui,sans-serif;color-scheme:light dark;--bg:#f2f5fa;--text:#172033}
 @media(prefers-color-scheme:dark){:host{--bg:#222631;--text:#f1f5fb}}
 .bar{position:absolute;top:12px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:12px;white-space:nowrap;background:var(--bg);color:var(--text);box-shadow:0 2px 12px #0001;border:1px solid #8899aa33;border-radius:10px;padding:10px 16px;pointer-events:auto}
 .row{position:absolute;border-radius:8px;display:flex;align-items:flex-start}
 .row:has(:checked){background:#287cf012;box-shadow:inset 3px 0 #1675ed77}
 input{margin:0;flex:none;width:19px;height:19px;accent-color:#0969df;cursor:pointer;pointer-events:auto}
 .row input{margin:5px 0 0 5px;filter:drop-shadow(0 1px 2px #7773)}
 button{background:transparent;border:0;font:inherit;color:inherit;cursor:pointer;padding:0}
 label{display:flex;gap:8px;align-items:center;cursor:pointer}
 span{padding-left:12px;border-left:1px solid #98a1b4}
 `
  const bar = document.createElement("div")
  bar.className = "bar"
  const all = document.createElement("input")
  all.type = "checkbox"
  const label = document.createElement("label")
  label.append(all, "全选")
  const count = document.createElement("span")
  const exit = document.createElement("button")
  exit.textContent = "退出选择"
  exit.onclick = () => send({ type: "exit" })
  all.onchange = () =>
    send({
      type: "all",
      checked: all.checked,
      ids: defaults(items),
    })
  bar.append(label, count, exit)
  shadow.append(style)
  const controls = rows.map(({ item }, index) => {
    const row = document.createElement("div")
    row.className = "row"
    const box = document.createElement("input")
    box.type = "checkbox"
    box.disabled = !allowed(item)
    box.setAttribute("aria-label", `选择第 ${index + 1} 条消息`)
    box.onchange = () => send({ type: "toggle", index })
    row.append(box)
    shadow.append(row)
    return { row, box }
  })
  shadow.append(bar)
  document.documentElement.append(host)
  let frame = 0
  function layout() {
    frame = 0
    const rects = rows.map(({ el }) => el.getBoundingClientRect())
    const visible = rects.filter((r) => r.width > 0)
    const left = Math.max(4, Math.min(...visible.map((r) => r.left)) - 34)
    const right = Math.min(
      innerWidth - 5,
      Math.max(...visible.map((r) => r.right)) + 8,
    )
    rects.forEach((rect, i) => {
      const control = controls[i]!
      const offscreen =
        !rect.width || rect.bottom <= 0 || rect.top >= innerHeight
      control.row.style.cssText = offscreen
        ? "display:none"
        : `top:${rect.top - 4}px;left:${left}px;width:${right - left}px;height:${rect.height + 8}px`
      control.box.style.transform = `translateY(${Math.max(0, Math.min(rect.height - 24, 64 - rect.top))}px)`
    })
  }
  function schedule() {
    frame ||= requestAnimationFrame(layout)
  }
  const observer = new ResizeObserver(schedule)
  for (const { el } of rows) observer.observe(el)
  window.addEventListener("scroll", schedule, true)
  window.addEventListener("resize", schedule)
  layout()
  return {
    update(ids: number[], locked: boolean) {
      const selected = new Set(ids)
      controls.forEach(({ box }, i) => {
        box.checked = selected.has(i)
        box.disabled = locked || !allowed(rows[i]!.item)
      })
      count.textContent = `已选 ${ids.length}/${rows.length} 条`
      all.checked = allChecked(items, ids)
      all.indeterminate = ids.length > 0 && !all.checked
      all.disabled = locked
      exit.disabled = locked
    },
    destroy() {
      observer.disconnect()
      window.removeEventListener("scroll", schedule, true)
      window.removeEventListener("resize", schedule)
      cancelAnimationFrame(frame)
      host.remove()
    },
  }
}
