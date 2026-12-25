import { CodeBlock } from "@tiptap/extension-code-block"
import {
  NodeViewContent,
  type NodeViewProps,
  NodeViewWrapper,
  ReactNodeViewRenderer,
} from "@tiptap/react"
import { useTranslation } from "react-i18next"

const languages = Object.entries({
  bash: "Bash",
  c: "C",
  cpp: "C++",
  csharp: "C#",
  css: "CSS",
  go: "Go",
  html: "HTML",
  java: "Java",
  javascript: "JavaScript",
  json: "JSON",
  markdown: "Markdown",
  powershell: "PowerShell",
  python: "Python",
  rust: "Rust",
  sql: "SQL",
  typescript: "TypeScript",
  xml: "XML",
  yaml: "YAML",
})

function CodeBlockView({ node, updateAttributes }: NodeViewProps) {
  const { t } = useTranslation()
  const language =
    typeof node.attrs.language === "string" ? node.attrs.language : ""

  return (
    <NodeViewWrapper className="my-3 rounded-md bg-muted">
      <div className="flex justify-end px-3 pt-2" contentEditable={false}>
        <select
          aria-label={t("note.format.codeLanguage")}
          className="max-w-full rounded-sm bg-muted px-1.5 py-1 text-xs text-muted-foreground hover:text-foreground"
          value={language}
          onChange={(event) =>
            updateAttributes({ language: event.currentTarget.value || null })
          }
        >
          <option value="">{t("note.format.plainCode")}</option>
          {language && !languages.some(([value]) => value === language) && (
            <option value={language}>{language}</option>
          )}
          {languages.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <pre className="overflow-x-auto">
        <NodeViewContent<"code"> as="code" />
      </pre>
    </NodeViewWrapper>
  )
}

export const NoteCodeBlock = CodeBlock.extend({
  addNodeView: () =>
    ReactNodeViewRenderer(CodeBlockView, { contentDOMElementTag: "span" }),
})
