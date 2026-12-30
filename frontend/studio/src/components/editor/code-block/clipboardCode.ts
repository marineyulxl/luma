import { closeHistory } from "@tiptap/pm/history"
import type { Slice } from "@tiptap/pm/model"
import type { EditorView } from "@tiptap/pm/view"
import { findLanguage } from "./noteCodeLanguages"

// 按较具体的语法优先匹配，避免把带类型标注的函数当作 JavaScript。
const signatures: [string, RegExp][] = [
  [
    "typescript",
    /^(?:export\s+)?(?:interface\s+\w+\s*\{|type\s+\w+\s*=|(?:const|let)\s+[\w$]+\s*:\s*\w+)/m,
  ],
  [
    "typescript",
    /^(?:export\s+)?(?:async\s+)?function\s+[\w$]+\s*\([^)\n]*\w+\??:\s*[\w$]+/m,
  ],
  ["python", /^(?:async\s+)?def\s+\w+\s*\([^\n]*\)\s*(?:->[^:\n]+)?:/m],
  ["python", /^(?:from\s+[\w.]+\s+import\s+|if __name__\s*==|print\s*\()/m],
  [
    "javascript",
    /^(?:export\s+)?(?:const|let|var)\s+(?:[\w$]+|\{[^}\n]+\}|\[[^\]\n]+\])\s*=/m,
  ],
  [
    "javascript",
    /^(?:export\s+(?:default\s+)?)?(?:async\s+)?function\s*\*?\s*[\w$]*\s*\(/m,
  ],
  ["javascript", /^import\s+.+?\s+from\s+['"]|^module\.exports\s*=/m],
  [
    "javascript",
    /^(?:console\.(?:log|info|warn|error|debug|table)|(?:document|window)\.\w+|alert|require|setTimeout|setInterval)\s*\(/m,
  ],
  [
    "javascript",
    /^[\w$.]+\.(?:map|filter|forEach|reduce|find)\(\s*(?:[\w$]+|\([^)\n]*\))\s*=>/m,
  ],
  ["sql", /^(?:SELECT\b[\s\S]+?\bFROM\s+|INSERT\s+INTO\s+|CREATE\s+TABLE\s+)/i],
]

// 只用于已确定为代码的粘贴内容。短表达式和普通文字不猜语言。
export function inferCodeLanguage(text: string) {
  const sample = text
    .slice(0, 8192)
    .trimStart()
    .replace(/^[ \t]+/gm, "")
  return signatures.find(([, pattern]) => pattern.test(sample))?.[0] ?? null
}

function languageTag(element: HTMLElement) {
  const tag =
    element.dataset.language ||
    element.dataset.lang ||
    Array.from(element.classList)
      .find((name) => /^(?:language|lang)-/i.test(name))
      ?.replace(/^(?:language|lang)-/i, "")
  if (tag && /^[\w#+.-]{1,64}$/.test(tag)) return tag
  if (element.lang && findLanguage(element.lang)) return element.lang
}

export function htmlCodeLanguage(pre: HTMLElement) {
  const code = pre.querySelector("code")
  return (
    (code && languageTag(code)) ||
    languageTag(pre) ||
    inferCodeLanguage(pre.textContent)
  )
}

function clipboardLanguage(clipboard: DataTransfer, text: string) {
  const metadata = clipboard.getData("vscode-editor-data")
  if (metadata) {
    try {
      const mode = JSON.parse(metadata)?.mode
      if (typeof mode === "string" && findLanguage(mode)) return mode
    } catch {
      // 剪贴板的编辑器元数据可能不完整，继续检查网页标记。
    }
  }
  const html = clipboard.getData("text/html")
  if (/<(?:pre|code)\b/i.test(html)) {
    const template = document.createElement("template")
    template.innerHTML = html
    const pre = template.content.querySelector("pre, code")
    if (pre instanceof HTMLElement)
      return htmlCodeLanguage(pre) ?? inferCodeLanguage(text)
  }
  return inferCodeLanguage(text)
}

export function pasteIntoCode(
  view: EditorView,
  clipboard: DataTransfer,
  slice: Slice,
) {
  const { $from, $to } = view.state.selection
  const block = $from.parent
  if (
    block.type.name !== "codeBlock" ||
    block.attrs.language ||
    !$from.sameParent($to) ||
    $from.parentOffset !== 0 ||
    $to.parentOffset !== block.content.size
  )
    return false
  const text = clipboard.getData("text/plain")
  if (!text) return false
  const language = clipboardLanguage(clipboard, text)
  if (!language) return false
  // 和粘贴共用一次撤销，沿用 ProseMirror 已规范换行的原始文本。
  const tr = closeHistory(view.state.tr)
    .setNodeAttribute($from.before(), "language", language)
    .replaceSelection(slice)
    .setMeta("paste", true)
    .setMeta("uiEvent", "paste")
  view.dispatch(tr.scrollIntoView())
  return true
}
