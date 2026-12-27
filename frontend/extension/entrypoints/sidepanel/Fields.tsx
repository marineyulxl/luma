import { ChevronDown, FolderClosed, Pencil, Plus, X } from "lucide-react"
import { useMemo, useState } from "react"
import type { Folder, Options } from "../../lib/studio"

export type FieldsValue = {
  folder_id: string | null
  tags: string[]
  memo: string
}
export const empty: FieldsValue = {
  folder_id: null,
  tags: [],
  memo: "",
}

function paths(folders: Folder[]) {
  const map = new Map(folders.map((f) => [f.id, f]))
  return folders
    .map((folder) => {
      let current: Folder | undefined = folder
      const path: string[] = []
      while (current && path.length < folders.length) {
        path.unshift(current.name)
        current = current.parent_id ? map.get(current.parent_id) : undefined
      }
      return { id: folder.id, name: path.join(" / ") }
    })
    .sort((a, b) => a.name.localeCompare(b.name))
}

export function Fields({
  options,
  title,
  setTitle,
  value,
  onChange,
}: {
  options: Options
  title: string
  setTitle: (s: string) => void
  value: FieldsValue
  onChange: (next: FieldsValue) => void
}) {
  const [adding, setAdding] = useState(false)
  const [tag, setTag] = useState("")
  const { folder_id, tags, memo } = value
  const folders = useMemo(() => paths(options.folders), [options.folders])
  function add(name: string) {
    const text = name.trim()
    if (text && !tags.includes(text))
      onChange({ ...value, tags: [...tags, text] })
    setTag("")
    setAdding(false)
  }
  return (
    <>
      <label>
        标题
        <span className="field">
          <input
            value={title}
            maxLength={255}
            onChange={(e) => setTitle(e.target.value)}
          />
          <Pencil size={15} />
        </span>
      </label>
      <label>
        保存位置
        <span className="field">
          <FolderClosed size={17} />
          <select
            value={folder_id ?? ""}
            onChange={(e) =>
              onChange({
                ...value,
                folder_id: e.target.value || null,
              })
            }
          >
            <option value="">未归类</option>
            {folders.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <ChevronDown size={16} />
        </span>
      </label>
      <section>
        <strong>标签</strong>
        <div className="tags">
          {tags.map((t) => (
            <button
              type="button"
              className="tag"
              key={t}
              aria-label={`移除 ${t}`}
              onClick={() =>
                onChange({ ...value, tags: tags.filter((v) => v !== t) })
              }
            >
              {t}
              <X size={13} />
            </button>
          ))}
          {tags.length < 30 && (
            <button
              type="button"
              className="add"
              aria-label="添加标签"
              onClick={() => setAdding(!adding)}
            >
              <Plus size={16} />
            </button>
          )}
        </div>
        {adding && (
          <fieldset
            aria-label="添加标签"
            className="picker"
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.stopPropagation()
                setAdding(false)
              }
            }}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault()
                add(tag)
              }}
            >
              <input
                aria-label="标签名称"
                placeholder="查找或新建标签"
                maxLength={80}
                value={tag}
                onChange={(e) => setTag(e.target.value)}
              />
              <button type="submit" disabled={!tag.trim()}>
                添加
              </button>
            </form>
            {options.tags
              .filter((t) => !tags.includes(t) && t.includes(tag))
              .map((t) => (
                <button type="button" key={t} onClick={() => add(t)}>
                  {t}
                </button>
              ))}
          </fieldset>
        )}
      </section>
      <label>
        下次想接着问什么？ <small>选填</small>
        <textarea
          placeholder="留下一句想继续聊的话…"
          rows={3}
          maxLength={4000}
          value={memo}
          onChange={(e) => onChange({ ...value, memo: e.target.value })}
        />
      </label>
    </>
  )
}
