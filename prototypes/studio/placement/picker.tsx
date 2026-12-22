import {
  Book,
  Check,
  ChevronRight,
  FileText,
  FolderMinus,
  Plus,
  Search,
  X,
} from "lucide-react"
import { useRef, useState } from "react"
import { hierarchy, type Library, name, type Page, type Space } from "./library"

export function Mark({ item }: { item?: Space | Page }) {
  if (!item) return <FolderMinus />
  return "color" in item ? (
    <Book style={{ color: item.color }} fill="currentColor" className="book" />
  ) : (
    <FileText />
  )
}

export function Picker({
  lib,
  moving,
  onChoose,
  onNew,
  close,
}: {
  lib: Library
  moving?: Page
  onChoose: (id: string) => void
  onNew: () => void
  close: () => void
}) {
  const [query, setQuery] = useState("")
  const [collapsed, setCollapsed] = useState<string[]>([])
  const [current, setCurrent] = useState(0)
  const list = useRef<HTMLDivElement>(null)
  const { label, children, canMove } = hierarchy(lib)
  const q = query.trim().toLowerCase()
  const rows: { item: Space | Page; level: number; hasChildren: boolean }[] = []
  function append(item: Space | Page, level: number) {
    if (moving && !canMove(moving.id, item.id)) return
    const nested = children(item.id).filter((x) => x.id !== moving?.id)
    if (!q || label(item.id).toLowerCase().includes(q))
      rows.push({ item, level, hasChildren: nested.length > 0 })
    if (q || !collapsed.includes(item.id))
      for (const p of nested) append(p, level + 1)
  }
  if (moving) {
    for (const s of lib.spaces) append(s, 0)
  } else {
    for (const p of lib.pages)
      if (!q || name(p).toLowerCase().includes(q))
        rows.push({ item: p, level: 0, hasChildren: false })
  }
  return (
    <div className="picker">
      <div className="line picker-title">
        <strong>
          {moving ? (moving.updated ? "移动到" : "选择位置") : "搜索笔记"}
        </strong>
        <button type="button" aria-label="关闭" onClick={close}>
          <X />
        </button>
      </div>
      <label className="line find">
        <Search />
        <input
          type="search"
          placeholder={moving ? "搜索空间或父笔记" : "搜索笔记标题"}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setCurrent(0)
          }}
          onKeyDown={(e) => {
            if (!rows.length || e.nativeEvent.isComposing) return
            if (e.key === "Enter") onChoose(rows[current].item.id)
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault()
              const next =
                (current + (e.key === "ArrowDown" ? 1 : -1) + rows.length) %
                rows.length
              setCurrent(next)
              list.current?.children[next]?.scrollIntoView({ block: "nearest" })
            }
          }}
        />
      </label>
      {moving && !q && (
        <button
          type="button"
          className="line clear-position"
          onClick={() => onChoose("")}
        >
          <FolderMinus />
          未归入空间{!moving.parent && <Check className="tick" />}
        </button>
      )}
      <div className="subheading">
        {q ? "搜索结果" : moving ? "我的空间" : "全部记录"}
      </div>
      <div className="results" ref={list}>
        {rows.map(({ item, level, hasChildren }, index) => {
          const folded = collapsed.includes(item.id)
          return (
            <div
              key={item.id}
              className="line result"
              data-highlight={index === current}
              style={{
                paddingLeft: !q && moving ? Math.min(level, 6) * 16 : 4,
              }}
              onPointerMove={() => setCurrent(index)}
            >
              {moving &&
                !q &&
                (hasChildren ? (
                  <button
                    type="button"
                    aria-label={`${folded ? "展开" : "收起"}${name(item)}`}
                    aria-expanded={!folded}
                    className="toggle"
                    onClick={() => {
                      setCurrent(0)
                      setCollapsed(
                        folded
                          ? collapsed.filter((id) => id !== item.id)
                          : [...collapsed, item.id],
                      )
                    }}
                  >
                    <ChevronRight />
                  </button>
                ) : (
                  <span className="spacer" />
                ))}
              <button
                type="button"
                className="choose"
                title={label(item.id)}
                onClick={() => onChoose(item.id)}
              >
                <Mark item={item} />
                <span className="trim">
                  {name(item)}
                  {(q || !moving) && "parent" in item && (
                    <small>{label(item.parent) || "未归入空间"}</small>
                  )}
                </span>
                {moving?.parent === item.id && <Check className="tick" />}
              </button>
            </div>
          )
        })}
        {!rows.length && (
          <p className="quiet">没有匹配的{moving ? "位置" : "笔记"}</p>
        )}
      </div>
      {moving && (
        <button type="button" className="create-space" onClick={onNew}>
          <Plus />
          新建空间
        </button>
      )}
    </div>
  )
}
