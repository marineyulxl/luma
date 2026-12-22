import * as Dialog from "@radix-ui/react-dialog"
import * as Popover from "@radix-ui/react-popover"
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  Files,
  FolderInput,
  FolderMinus,
  FolderOpen,
  Maximize2,
  Minimize2,
  Moon,
  PanelLeft,
  Plus,
  Search,
  SquarePen,
  Sun,
  X,
} from "lucide-react"
import { useEffect, useState } from "react"
import { createRoot } from "react-dom/client"
import { Toaster, toast } from "sonner"
import logo from "../../../frontend/studio/public/assets/images/luma-logo.png"
import "../../../frontend/studio/src/studio.css"
import { Editor } from "./Editor"
import {
  hierarchy,
  type Library,
  name,
  type Page,
  type Space,
  sample,
  storageKey,
} from "./library"
import { Mark, Picker } from "./picker"
import { usePageDrag } from "./usePageDrag"
import "./style.css"

function load() {
  try {
    const value = localStorage.getItem(storageKey)
    if (value) return JSON.parse(value) as Library
  } catch {}
  return sample()
}
function blank(parent: string): Page {
  return {
    parent,
    id: crypto.randomUUID(),
    title: "",
    body: "",
    updated: 0,
    preview: "",
  }
}
function group(time: number) {
  const today = new Date().setHours(0, 0, 0, 0)
  if (time >= today) return "今天"
  if (time >= today - 86400000) return "昨天"
  return "更早"
}
function timeLabel(time: number) {
  const d = new Date(time)
  return group(time) === "今天"
    ? d.toTimeString().slice(0, 5)
    : `${d.getMonth() + 1}月${d.getDate()}日`
}

function App() {
  const [lib, setLib] = useState(load)
  const [error, setError] = useState(false)
  const [draft, setDraft] = useState(() => blank(""))
  const [active, setActive] = useState(() => {
    try {
      const previous = localStorage.getItem(`${storageKey}:active`)
      if (previous && lib.pages.some((p) => p.id === previous)) return previous
    } catch {}
    return lib.pages[0]?.id
  })
  const [scope, setScope] = useState("all")
  const [reverse, setReverse] = useState(false)
  const [expanded, setExpanded] = useState(["life", "design", "tech"])
  const [showFilter, setShowFilter] = useState(true)
  const [dialog, setDialog] = useState<"search" | "move" | "space" | null>(null)
  const [target, setTarget] = useState<Page>()
  const [picker, setPicker] = useState(false)
  const [focus, setFocus] = useState(false)
  const [dark, setDark] = useState(false)
  const [nav, setNav] = useState(() => window.innerWidth >= 920)
  const [reading, setReading] = useState(true)
  const { path, label, children, canMove, inSpace } = hierarchy(lib)
  const page =
    lib.pages.find((p) => p.id === active) ??
    (draft.id === active ? draft : undefined)
  const sorted = lib.pages.toSorted(
    (a, b) => (reverse ? 1 : -1) * (a.updated - b.updated),
  )
  const loose = sorted.filter((p) => !inSpace(p))
  const listing = (id: string) =>
    id === "all"
      ? sorted
      : id === "loose"
        ? loose
        : sorted.filter((p) => path(p.id).some((a) => a.id === id))
  const rows = listing(scope)
  const heading =
    scope === "all"
      ? "全部记录"
      : scope === "loose"
        ? "未归入空间"
        : label(scope)
  const sortedLib = { ...lib, pages: sorted }
  useEffect(() => {
    if (page?.updated) {
      try {
        localStorage.setItem(`${storageKey}:active`, page.id)
      } catch {}
    }
  }, [page?.id, page?.updated])
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(lib))
      setError(false)
    } catch {
      setError(true)
    }
  }, [lib])
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark)
  }, [dark])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === "Escape" && !dialog && !picker) {
        setFocus(false)
        if (window.innerWidth < 920) setNav(false)
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        setPicker(false)
        setDialog("search")
      }
    }
    window.addEventListener("keydown", key)
    return () => window.removeEventListener("keydown", key)
  }, [dialog, picker])

  function open(id: string, filter = scope) {
    setActive(id)
    setScope(filter)
    setDialog(null)
    setPicker(false)
    setReading(true)
    if (window.innerWidth < 920) setNav(false)
  }
  function browse(id: string) {
    open(listing(id)[0]?.id, id)
    setReading(false)
    if (id === "all" || id === "loose") setShowFilter(true)
    else reveal(id)
  }
  function reveal(id: string) {
    setExpanded((prev) => [
      ...new Set([...prev, ...path(id).map((a) => a.id), id]),
    ])
  }
  function create(parent = "") {
    const next = blank(parent)
    setDraft(next)
    open(next.id, parent ? (path(parent)[0]?.id ?? "all") : "all")
    if (parent) reveal(parent)
  }
  function change(patch: Partial<Page>) {
    if (!page) return
    const next = { ...page, ...patch, updated: Date.now() }
    if (!page.updated && !next.title.trim() && !next.preview) {
      setDraft({ ...next, updated: 0 })
      return
    }
    setLib((prev) => ({
      ...prev,
      pages: page.updated
        ? prev.pages.map((p) => (p.id === next.id ? next : p))
        : [next, ...prev.pages],
    }))
  }

  function move(item: Page, parent: string, added?: Space) {
    setDialog(null)
    setPicker(false)
    if (item.parent === parent || (!added && !canMove(item.id, parent))) return
    const updated = {
      spaces: added ? [...lib.spaces, added] : lib.spaces,
      pages: lib.pages.map((p) => (p.id === item.id ? { ...p, parent } : p)),
    }
    setLib(updated)
    if (!item.updated) setDraft({ ...item, parent })
    if (parent) reveal(parent)
    const next = hierarchy(updated)
    const current = updated.pages.find((x) => x.id === active)
    if (
      scope !== "all" &&
      (!current ||
        (scope === "loose"
          ? next.inSpace(current)
          : !next.path(current.id).some((a) => a.id === scope)))
    )
      setScope("all")
    toast.dismiss()
    toast.success(
      parent
        ? `${item.updated ? "已移至" : "位置已选"}「${next.label(parent)}」`
        : "已移出空间",
      {
        id: "move",
        duration: 5500,
        action: {
          label: "撤销",
          onClick: () => {
            setLib((prev) => {
              const tree = hierarchy(prev)
              if (!tree.canMove(item.id, item.parent)) return prev
              return {
                ...prev,
                pages: prev.pages.map((p) =>
                  p.id === item.id && p.parent === parent
                    ? { ...p, parent: item.parent }
                    : p,
                ),
              }
            })
            setDraft((prev) =>
              prev.id === item.id ? { ...prev, parent: item.parent } : prev,
            )
            setScope("all")
          },
        },
      },
    )
  }
  function addSpace(item?: Page) {
    setTarget(item)
    setPicker(false)
    setDialog("space")
  }
  function moveDialog(item: Page) {
    setTarget(item)
    setDialog("move")
  }
  const { dropProps, draggable, ghost } = usePageDrag(canMove, move)
  function tree(item: Page | Space, level = 0): React.ReactNode {
    const isSpace = "color" in item
    const nested = children(item.id)
    const visible = expanded.includes(item.id)
    return (
      <li key={item.id}>
        <div
          className="line node"
          data-active={isSpace ? scope === item.id : active === item.id}
          style={{ paddingLeft: Math.min(level, 5) * 16 }}
          {...dropProps(item.id)}
        >
          {nested.length ? (
            <button
              type="button"
              className="toggle"
              aria-expanded={visible}
              aria-label={`${visible ? "收起" : "展开"}${name(item)}`}
              onClick={() =>
                setExpanded(
                  visible
                    ? expanded.filter((x) => x !== item.id)
                    : [...expanded, item.id],
                )
              }
            >
              <ChevronRight />
            </button>
          ) : (
            <span className="spacer" />
          )}
          <button
            type="button"
            className="branch"
            {...(isSpace ? {} : draggable(item))}
            title={name(item)}
            onClick={() =>
              isSpace ? browse(item.id) : open(item.id, path(item.id)[0].id)
            }
          >
            <Mark item={item} />
            <span className="trim">{name(item)}</span>
          </button>
          <button
            type="button"
            className="mini add"
            title={`在「${name(item)}」中新建笔记`}
            aria-label={`在「${name(item)}」中新建笔记`}
            onClick={() => create(item.id)}
          >
            <Plus />
          </button>
        </div>
        {visible && nested.length > 0 && (
          <ul>{nested.map((x) => tree(x, level + 1))}</ul>
        )}
      </li>
    )
  }
  const navButton = (
    <button
      type="button"
      className="mini"
      aria-label={nav ? "收起侧栏" : "展开侧栏"}
      onClick={() => setNav(!nav)}
    >
      <PanelLeft />
    </button>
  )
  const newButton = (
    <button
      type="button"
      className="mini"
      title="新建笔记"
      aria-label="新建笔记"
      onClick={() => create(scope === "all" || scope === "loose" ? "" : scope)}
    >
      <SquarePen />
    </button>
  )
  return (
    <div
      className="workspace"
      data-reading={reading && !!page}
      data-focus={focus}
    >
      {nav && !focus && (
        <>
          <button
            type="button"
            aria-label="关闭导航"
            className="shade"
            onClick={() => setNav(false)}
          />
          <aside>
            <header className="line">
              <img src={logo} alt="" />
              <strong>灵脑</strong>
              {navButton}
            </header>
            <button
              type="button"
              className="search"
              onClick={() => setDialog("search")}
            >
              <Search />
              搜索<kbd>⌘ K</kbd>
            </button>
            <nav>
              <button type="button" onClick={() => create()}>
                <SquarePen />
                新建笔记
              </button>
              <div className="line all" data-active={scope === "all"}>
                <button type="button" onClick={() => browse("all")}>
                  <Files />
                  全部记录<small>{lib.pages.length}</small>
                </button>
                <button
                  type="button"
                  className="toggle"
                  aria-expanded={showFilter}
                  aria-label="展开或收起筛选"
                  onClick={() => setShowFilter(!showFilter)}
                >
                  <ChevronRight />
                </button>
              </div>
              {(showFilter || ghost) && (
                <button
                  type="button"
                  className="loose"
                  data-active={scope === "loose"}
                  onClick={() => browse("loose")}
                  {...dropProps("")}
                >
                  <FolderMinus />
                  未归入空间<small>{loose.length}</small>
                </button>
              )}
            </nav>
            <div className="line subheading">
              我的空间
              <button
                type="button"
                className="mini"
                title="新建空间"
                aria-label="新建空间"
                onClick={() => addSpace()}
              >
                <Plus />
              </button>
            </div>
            <ul className="tree">{lib.spaces.map((s) => tree(s))}</ul>
            <footer className="line">
              <span className="avatar">L</span>
              <span>本地预览</span>
              <button
                type="button"
                className="mini"
                onClick={() => setDark(!dark)}
                aria-label="切换外观"
              >
                {dark ? <Sun /> : <Moon />}
              </button>
            </footer>
          </aside>
        </>
      )}
      {!focus && (
        <section className="index">
          <header className="line">
            {!nav && navButton}
            <strong className="trim">{heading}</strong>
            <button
              type="button"
              className="mini"
              aria-label="切换时间排序"
              title="切换时间排序"
              onClick={() => setReverse(!reverse)}
            >
              {reverse ? <ArrowUpNarrowWide /> : <ArrowDownWideNarrow />}
            </button>
            {newButton}
          </header>
          <div className="entries">
            {rows.map((p, i) => (
              <div key={p.id}>
                {(!i || group(rows[i - 1].updated) !== group(p.updated)) && (
                  <div className="subheading">{group(p.updated)}</div>
                )}
                <div className="entry" data-active={p.id === active}>
                  <button
                    type="button"
                    {...draggable(p)}
                    onClick={() => open(p.id)}
                    aria-label={name(p)}
                    onContextMenu={(e) => {
                      e.preventDefault()
                      moveDialog(p)
                    }}
                  >
                    <span className="line">
                      <strong className="trim">{name(p)}</strong>
                      <time>{timeLabel(p.updated)}</time>
                    </span>
                    <span className="trim summary">
                      {p.preview || "暂无正文"}
                    </span>
                    <span className="line place">
                      {p.parent ? <FolderOpen /> : <FolderMinus />}
                      <span className="trim">
                        {label(p.parent) || "未归入空间"}
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    className="mini move"
                    title="移动到…"
                    aria-label={`移动「${name(p)}」`}
                    onClick={() => moveDialog(p)}
                  >
                    <FolderInput />
                  </button>
                </div>
              </div>
            ))}
            {!rows.length && <p className="quiet">这里还没有笔记</p>}
          </div>
        </section>
      )}
      <main>
        {page ? (
          <>
            <header className="line paper-head">
              {!focus && (
                <button
                  type="button"
                  className="mini back"
                  aria-label="返回列表"
                  onClick={() => setReading(false)}
                >
                  <ChevronLeft />
                </button>
              )}
              <Popover.Root open={picker} onOpenChange={setPicker}>
                <Popover.Trigger
                  className="destination"
                  title={label(page.parent) || "选择位置"}
                >
                  <FolderOpen />
                  <span className="trim">
                    {label(page.parent) || "选择位置"}
                  </span>
                  <ChevronDown />
                </Popover.Trigger>
                <Popover.Portal>
                  <Popover.Content
                    align="start"
                    collisionPadding={10}
                    sideOffset={8}
                    className="pop"
                    aria-label="笔记位置"
                    onOpenAutoFocus={(e) => {
                      e.preventDefault()
                      document
                        .querySelector<HTMLInputElement>(".picker input")
                        ?.focus()
                    }}
                  >
                    <Picker
                      lib={lib}
                      moving={page}
                      close={() => setPicker(false)}
                      onChoose={(id) => move(page, id)}
                      onNew={() => addSpace(page)}
                    />
                  </Popover.Content>
                </Popover.Portal>
              </Popover.Root>
              <span role="status" className="line status">
                {error ? (
                  "无法保存到本机"
                ) : page.updated ? (
                  <>
                    <Check />
                    已存到本机
                  </>
                ) : (
                  ""
                )}
              </span>
              <button
                type="button"
                aria-label="专注写作"
                className="mini"
                onClick={() => setFocus(!focus)}
              >
                {focus ? <Minimize2 /> : <Maximize2 />}
              </button>
              <Popover.Root key={page.id}>
                <Popover.Trigger aria-label="更多操作" className="mini">
                  <Ellipsis />
                </Popover.Trigger>
                <Popover.Portal>
                  <Popover.Content
                    align="end"
                    className="pop more"
                    sideOffset={6}
                  >
                    <Popover.Close onClick={() => moveDialog(page)}>
                      <FolderInput />
                      移动到…
                    </Popover.Close>
                    {page.updated > 0 && inSpace(page) && (
                      <Popover.Close onClick={() => create(page.id)}>
                        <Plus />
                        新建子笔记
                      </Popover.Close>
                    )}
                  </Popover.Content>
                </Popover.Portal>
              </Popover.Root>
            </header>
            <div className="paper" key={page.id}>
              <Editor page={page} change={change} />
              {children(page.id).length > 0 && (
                <div className="child-links">
                  <div className="subheading">子笔记</div>
                  {children(page.id).map((p) => (
                    <button type="button" key={p.id} onClick={() => open(p.id)}>
                      <Mark item={p} />
                      {name(p)}
                      <ChevronRight />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </>
        ) : (
          <button
            type="button"
            className="empty"
            onClick={() =>
              create(scope === "loose" || scope === "all" ? "" : scope)
            }
          >
            <SquarePen />
            新建笔记
          </button>
        )}
      </main>
      <Dialog.Root
        open={!!dialog}
        onOpenChange={(v) => {
          if (!v) setDialog(null)
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="veil" />
          <Dialog.Content
            className="pop modal"
            aria-describedby={undefined}
            onOpenAutoFocus={(e) => {
              e.preventDefault()
              document.querySelector<HTMLInputElement>(".modal input")?.focus()
            }}
          >
            <Dialog.Title hidden>
              {dialog === "space"
                ? "新建空间"
                : dialog === "move"
                  ? "移动笔记"
                  : "搜索笔记"}
            </Dialog.Title>
            {dialog === "space" ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  const value = String(
                    new FormData(e.currentTarget).get("title"),
                  ).trim()
                  if (!value || lib.spaces.some((s) => s.title === value)) {
                    toast.error("请填写未使用的空间名称")
                    return
                  }
                  const space = {
                    title: value,
                    id: crypto.randomUUID(),
                    color: "#cf8842",
                  }
                  if (target) move(target, space.id, space)
                  else {
                    setLib({ ...lib, spaces: [...lib.spaces, space] })
                    setDialog(null)
                    toast.success("已新建空间")
                  }
                }}
              >
                <div className="line picker-title">
                  <strong>新建空间</strong>
                  <Dialog.Close aria-label="关闭">
                    <X />
                  </Dialog.Close>
                </div>
                <input
                  required
                  name="title"
                  maxLength={40}
                  placeholder="空间名称"
                  aria-label="空间名称"
                />
                <button type="submit">
                  {target ? "创建并设为位置" : "创建"}
                </button>
              </form>
            ) : (
              <Picker
                lib={dialog === "move" ? lib : sortedLib}
                moving={dialog === "move" ? target : undefined}
                onNew={() => addSpace(target)}
                close={() => setDialog(null)}
                onChoose={(id) =>
                  dialog === "move" && target
                    ? move(target, id)
                    : open(id, "all")
                }
              />
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      {ghost && (
        <div
          className="drag-label line"
          style={{ left: ghost.x + 10, top: ghost.y + 10 }}
        >
          <Mark item={ghost.page} />
          <span className="trim">{name(ghost.page)}</span>
        </div>
      )}
      <Toaster theme={dark ? "dark" : "light"} position="bottom-center" />
    </div>
  )
}

createRoot(document.getElementById("root")!).render(<App />)
