import { Check, LockKeyhole, RefreshCw, X } from "lucide-react"
import { useEffect, useEffectEvent, useRef, useState } from "react"
import { createRoot } from "react-dom/client"
import {
  allChecked,
  allowed,
  defaults,
  type Mode,
  recent,
  type Snapshot,
  selected,
} from "../../lib/chat"
import {
  type ClipResult,
  type ConversationClip,
  connection,
  type Link,
  type Options,
  origin,
  studio,
} from "../../lib/studio"
import { empty, Fields } from "./Fields"
import { capture, connect } from "./session"
import "./style.css"

const errors: Record<string, string> = {
  permission: "请回到聊天页，点击浏览器工具栏的灵脑图标，允许读取当前页。",
  unsupported: "暂不支持此页面。请打开豆包或 ChatGPT 的普通对话页。",
  changed: "对话或页面已变化，请重新读取并核对。",
  disconnected: "与灵脑的连接已断开，请重新连接原账号。",
  account_changed: "账号已变化或登录已过期，请重新连接。",
  retry: "暂时无法确认结果，请检查网络后重试。",
  invalid: "请检查标题和消息长度，单次最多收藏 500 条、2 MB 文字。",
  not_found: "保存位置已失效，请重新选择。",
  message_changed: "原消息已编辑，已保留旧版。请重新选择。",
  multiple_clips: "所选消息分属多条收藏，请分别选择。",
  clip_trashed: "原收藏在回收站，请先恢复。",
  version_conflict: "原收藏有新的修改，请重新核对。",
}
const roles = { user: "我", assistant: "AI", unknown: "未知" }
const modes = {
  all: "全部对话",
  recent: "最近一轮",
  custom: "自选消息",
} as const
function closePanel() {
  window.close()
}

function App() {
  const [link, setLink] = useState<Link>()
  const [auto, setAuto] = useState(false)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    void connection().then(({ link }) => {
      setAuto(!!link)
      setLink(link)
      setReady(true)
    })
    function changed(changes: Record<string, chrome.storage.StorageChange>) {
      if (changes.link) {
        setAuto(false)
        setLink(changes.link.newValue as Link | undefined)
      }
    }
    chrome.storage.session.onChanged.addListener(changed)
    return () => chrome.storage.session.onChanged.removeListener(changed)
  }, [])
  if (!ready) return null
  return link ? (
    <Panel key={link.owner} link={link} auto={auto} />
  ) : (
    <>
      <Header close={closePanel} />
      <main className="intro">
        <h1>连接灵脑</h1>
        <p>
          在 Studio 确认账号后，即可收藏当前对话。确认收藏前，消息只留在本机。
        </p>
        <p>{origin}</p>
        <button
          type="button"
          className="primary"
          onClick={() => void connect()}
        >
          连接灵脑
        </button>
      </main>
    </>
  )
}
function Header({ close }: { close: () => void }) {
  return (
    <header>
      <img src="/icon/48.png" alt="" width="26" height="26" />
      灵脑
      <button type="button" aria-label="关闭" onClick={close}>
        <X size={18} />
      </button>
    </header>
  )
}
function Panel({ link, auto }: { link: Link; auto: boolean }) {
  const [structure, setStructure] = useState("")
  const [noReply, setNoReply] = useState(false)
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [ids, setIds] = useState<number[]>([])
  const [mode, setMode] = useState<Mode>("all")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [options, setOptions] = useState<Options>()
  const [edited, setEdited] = useState<string>()
  const [fields, setFields] = useState(empty)
  const [result, setResult] = useState<ClipResult>()
  const port = useRef<Awaited<ReturnType<typeof capture>> | undefined>(
    undefined,
  )
  const request = useRef<{ payload: string; id: string } | undefined>(undefined)
  const active = useRef(true)
  const latest = useRef({ close: () => {}, busy: false })
  const items = snapshot?.items ?? []
  const messages = selected(items, ids)
  const title = edited ?? messages[0]?.text.split("\n")[0]?.slice(0, 255) ?? ""
  const done = result?.status === "saved"
  const locked = busy || !!result || error === "changed"
  function close() {
    if (
      busy ||
      (!done && fields.memo.trim() && !window.confirm("放弃还没收藏的补记？"))
    )
      return
    port.current?.close()
    closePanel()
  }
  latest.current = { close, busy }
  function toggle(index: number) {
    setMode("custom")
    setIds((old) =>
      old.includes(index) ? old.filter((v) => v !== index) : [...old, index],
    )
  }
  function all(checked: boolean) {
    setMode(checked ? "all" : "custom")
    setIds(checked ? defaults(items) : [])
  }
  async function open() {
    setError("")
    setBusy(true)
    try {
      const choices = await studio<Options>(link, { kind: "options" })
      if (!active.current) return
      setOptions(choices)
      port.current?.close()
      const opened = await capture((e) => {
        if (e.type === "noReply") {
          setNoReply(true)
          return
        }
        if (e.type === "snapshot") {
          setNoReply(false)
          setStructure(e.structure ?? "")
          if (e.structure) setEdited(undefined)
          setError("")
          setSnapshot(e.snapshot)
          setResult(undefined)
          setIds(e.ids ?? defaults(e.snapshot.items))
          setMode(e.ids ? "custom" : "all")
        } else if (e.type === "changed") {
          setError("changed")
          port.current?.close()
          port.current = undefined
        } else if (e.type === "exit") latest.current.close()
        else if (!latest.current.busy) {
          if (e.type === "toggle") toggle(e.index)
          if (e.type === "all") {
            setMode(e.checked ? "all" : "custom")
            setIds(e.checked ? e.ids : [])
          }
        }
      })
      if (active.current) port.current = opened
      else opened.close()
    } catch (err) {
      setError(
        err instanceof Error && err.message in errors
          ? err.message
          : "permission",
      )
    } finally {
      setBusy(false)
    }
  }
  const onOpen = useEffectEvent(() => {
    if (auto) void open()
  })
  useEffect(() => {
    onOpen()
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) latest.current.close()
    }
    window.addEventListener("keydown", esc)
    return () => {
      active.current = false
      window.removeEventListener("keydown", esc)
      port.current?.close()
    }
  }, [])
  useEffect(() => {
    if (snapshot) port.current?.update(ids, locked)
  }, [snapshot, ids, locked])
  function reread() {
    if (
      error === "changed" &&
      !port.current &&
      fields.memo.trim() &&
      !confirm("重新读取将清除当前补记，继续吗？")
    )
      return
    if (error === "changed" && !port.current) setFields(empty)
    setError("")
    setResult(undefined)
    setEdited(undefined)
    if (!port.current || !options) {
      setSnapshot(undefined)
      void open()
    } else port.current.read(ids)
  }
  async function save() {
    if (!snapshot || busy || !messages.length) return
    setBusy(true)
    setError("")
    try {
      if (!(await port.current?.check(ids))) throw Error("changed")
      const payload: Omit<ConversationClip, "request_id"> = {
        account_id: link.owner,
        platform: snapshot.platform,
        conversation_id: snapshot.conversation_id,
        page_id: snapshot.page_id,
        title,
        messages,
        ...fields,
        ...(result
          ? { append_to: result.content_id, expected_version: result.version }
          : {}),
      }
      const key = JSON.stringify(payload)
      if (request.current?.payload !== key)
        request.current = { payload: key, id: crypto.randomUUID() }
      const saved = await studio<ClipResult>(link, {
        kind: "save",
        body: { ...payload, request_id: request.current.id },
      })
      setResult(saved)
      if (saved.status === "saved") {
        port.current?.close()
        port.current = undefined
      }
    } catch (err) {
      const code = err instanceof Error ? err.message : "retry"
      setError(code in errors ? code : "retry")
      if (code === "version_conflict") setResult(undefined)
    } finally {
      setBusy(false)
    }
  }
  const connectedDocument = useRef(link.documentId)
  useEffect(() => {
    if (connectedDocument.current !== link.documentId) {
      connectedDocument.current = link.documentId
      setError((old) =>
        old === "account_changed" || old === "disconnected" ? "" : old,
      )
    }
  }, [link.documentId])
  const reconnect = ["disconnected", "account_changed"].includes(error)
  const status = error && <p role="alert">{errors[error]}</p>
  const openNote = result && (
    <button
      type="button"
      className="secondary"
      onClick={() =>
        chrome.tabs.create({ url: `${origin}/n/${result.content_id}` })
      }
    >
      在灵脑打开
    </button>
  )
  const manualReply = snapshot?.platform === "chatgpt" && !locked && (
    <div>
      <p>
        {structure
          ? "仅预览划选的 AI 回复。重新读取可返回全部对话。"
          : "漏了回复？用鼠标在网页划选一条已生成的 GPT 回复，再点下方按钮。将替换当前选择。"}
      </p>
      <button
        className="link"
        type="button"
        onClick={() => port.current?.reply()}
      >
        只选划线内容作为 AI 回复
      </button>
      {noReply && (
        <p role="alert">
          请等生成结束，只划选回复正文（最多 20 万字），不要包含提问或输入框。
        </p>
      )}
      {structure && (
        <details>
          <summary>页面结构（不含正文）</summary>
          <p style={{ overflowWrap: "anywhere" }}>{structure}</p>
        </details>
      )}
    </div>
  )
  const disconnect = () => {
    if (!fields.memo || confirm("断开连接并放弃未保存的补记？"))
      void chrome.storage.session.remove("link")
  }
  return (
    <>
      <Header close={close} />
      {!snapshot || !items.length ? (
        <main className="intro">
          <h1>{snapshot ? "未识别到消息" : "收藏对话"}</h1>
          <p>已连接 {link.account}。请保持 Studio 标签页打开。</p>
          {status}
          {manualReply}
          <button
            type="button"
            className="primary"
            disabled={busy}
            onClick={() => (reconnect ? connect() : open())}
          >
            {busy ? "正在读取…" : reconnect ? "重新连接" : "读取当前对话"}
          </button>
          <button type="button" onClick={disconnect}>
            断开连接
          </button>
        </main>
      ) : done ? (
        <main className="intro">
          <Check size={34} />
          <h1>
            {result.added ? `已收藏 ${result.added} 条消息` : "已追加补记"}
          </h1>
          {openNote}
          <button type="button" onClick={close}>
            继续聊天
          </button>
        </main>
      ) : (
        <>
          <main>
            <div className="heading">
              <h1>收藏对话</h1>
              <button
                type="button"
                aria-label="重新读取"
                title="重新读取"
                disabled={busy}
                onClick={reread}
              >
                <RefreshCw size={15} />
              </button>
            </div>
            <div className="source">
              来自{snapshot.platform === "doubao" ? "豆包" : " ChatGPT"} ·
              已加载 {items.length} 条，按片段保存
            </div>
            <fieldset disabled={locked}>
              <div className="modes">
                {(Object.keys(modes) as Mode[]).map((m) => (
                  <button
                    type="button"
                    key={m}
                    aria-pressed={mode === m}
                    onClick={() => {
                      setMode(m)
                      if (m !== "custom")
                        setIds(m === "all" ? defaults(items) : recent(items))
                    }}
                  >
                    {modes[m]}
                  </button>
                ))}
              </div>
              {manualReply}
              <label className="count">
                <input
                  type="checkbox"
                  checked={allChecked(items, ids)}
                  ref={(node) => {
                    if (node)
                      node.indeterminate = ids.length > 0 && !node.checked
                  }}
                  onChange={(e) => all(e.target.checked)}
                />
                <span aria-live="polite">
                  已选{ids.length === items.length ? "全部 " : " "}
                  {ids.length} 条消息
                </span>
              </label>
              {mode === "recent" && !recent(items).length && (
                <p>末轮尚未完成或无法配对，请自选消息。</p>
              )}
              {items.some((m) => m.busy) && (
                <p>生成中的消息已跳过，完成后可重新读取。</p>
              )}
              {items.some((m) => m.role === "unknown") && (
                <p>发言人未知的消息请手动勾选。</p>
              )}
              {items.some((m) => m.missing_media || !m.text) && (
                <p>仅保存文字，图片与附件会标注缺失。</p>
              )}
              {messages.some((m) => m.gap) && <p>中间有未收藏的消息</p>}
              {ids.length === 1 && messages[0]?.role === "assistant" && (
                <p>
                  未包含对应问题{" "}
                  {items[ids[0]! - 1]?.role === "user" &&
                    allowed(items[ids[0]! - 1]!) && (
                      <button
                        type="button"
                        className="link"
                        onClick={() => toggle(ids[0]! - 1)}
                      >
                        选中问题
                      </button>
                    )}
                </p>
              )}
              <details key={mode} open={mode === "custom" || mode === "recent"}>
                <summary>核对原文</summary>
                <div className="preview">
                  {items.map((m, i) =>
                    mode !== "recent" || ids.includes(i) ? (
                      <label key={i}>
                        <input
                          type="checkbox"
                          disabled={!allowed(m)}
                          checked={ids.includes(i)}
                          onChange={() => toggle(i)}
                        />
                        <span>
                          <b>{roles[m.role]}</b>
                          {m.html
                            ? " · 原文快照"
                            : m.layout?.length
                              ? " · 保留排版"
                              : ""}
                          {m.busy ? " · 生成中" : ""}
                          {m.missing_media ? " · 不含附件" : ""}
                          {"\n"}
                          {m.text || "仅含附件或未识别到文字"}
                        </span>
                      </label>
                    ) : null,
                  )}
                </div>
              </details>
              {options && (
                <Fields
                  options={options}
                  title={title}
                  setTitle={setEdited}
                  value={fields}
                  onChange={setFields}
                />
              )}
            </fieldset>
          </main>
          <footer>
            {status}
            {result && (
              <section>
                <strong>
                  {result.status === "partial"
                    ? "部分消息已收藏"
                    : "这些消息已收藏"}
                </strong>
                {result.pending?.map((i) => (
                  <p key={i}>
                    新增第 {i + 1} 条 · {messages[i]?.text.slice(0, 40)}
                  </p>
                ))}
                <p>原收藏的标题、目录和标签保持不变。</p>
                {openNote}
                <button type="button" onClick={() => setResult(undefined)}>
                  返回修改
                </button>
              </section>
            )}
            <div className="private">
              <LockKeyhole size={15} />
              仅自己可见
              <button
                type="button"
                disabled={busy}
                title="断开连接"
                onClick={disconnect}
              >
                {link.account} · 断开
              </button>
            </div>
            {reconnect ? (
              <button
                type="button"
                className="primary"
                onClick={() => connect()}
              >
                重新连接
              </button>
            ) : result?.status === "duplicate" && !fields.memo.trim() ? null : (
              <button
                type="button"
                className="primary"
                disabled={
                  busy ||
                  !messages.length ||
                  !title.trim() ||
                  error === "changed"
                }
                onClick={save}
              >
                {busy
                  ? "收藏中…"
                  : !ids.length
                    ? "请至少选择一条消息"
                    : result?.status === "partial"
                      ? `仅添加 ${result.pending?.length} 条`
                      : result
                        ? "追加补记"
                        : `收藏 ${ids.length} 条消息`}
              </button>
            )}
          </footer>
        </>
      )}
    </>
  )
}
createRoot(document.getElementById("root")!).render(<App />)
