import type {
  Language as CodeLanguage,
  LanguageSupport,
} from "@codemirror/language"

type Language = {
  value: string
  label: string
  aliases: string[]
  load: (tag: string) => Promise<CodeLanguage | LanguageSupport>
}

function language(
  value: string,
  label: string,
  load: Language["load"],
  ...aliases: string[]
): Language {
  return { value, label, load, aliases }
}

export const codeLanguages = [
  language(
    "bash",
    "Bash",
    async () => {
      const [{ StreamLanguage }, { shell }] = await Promise.all([
        import("@codemirror/language"),
        import("@codemirror/legacy-modes/mode/shell"),
      ])
      return StreamLanguage.define(shell)
    },
    "sh",
    "shell",
  ),
  language("c", "C", async () => (await import("@codemirror/lang-cpp")).cpp()),
  language(
    "cpp",
    "C++",
    async () => (await import("@codemirror/lang-cpp")).cpp(),
    "c++",
  ),
  language(
    "csharp",
    "C#",
    async () => {
      const [{ StreamLanguage }, { csharp }] = await Promise.all([
        import("@codemirror/language"),
        import("@codemirror/legacy-modes/mode/clike"),
      ])
      return StreamLanguage.define(csharp)
    },
    "cs",
    "c#",
  ),
  language("css", "CSS", async () =>
    (await import("@codemirror/lang-css")).css(),
  ),
  language(
    "go",
    "Go",
    async () => (await import("@codemirror/lang-go")).go(),
    "golang",
  ),
  language("html", "HTML", async () =>
    (await import("@codemirror/lang-html")).html(),
  ),
  language("java", "Java", async () =>
    (await import("@codemirror/lang-java")).java(),
  ),
  language(
    "javascript",
    "JavaScript",
    async () =>
      (await import("@codemirror/lang-javascript")).javascript({ jsx: true }),
    "js",
    "jsx",
  ),
  language("json", "JSON", async () =>
    (await import("@codemirror/lang-json")).json(),
  ),
  language(
    "markdown",
    "Markdown",
    async () => (await import("@codemirror/lang-markdown")).markdown(),
    "md",
  ),
  language(
    "powershell",
    "PowerShell",
    async () => {
      const [{ StreamLanguage }, { powerShell }] = await Promise.all([
        import("@codemirror/language"),
        import("@codemirror/legacy-modes/mode/powershell"),
      ])
      return StreamLanguage.define(powerShell)
    },
    "ps1",
    "pwsh",
  ),
  language(
    "python",
    "Python",
    async () => (await import("@codemirror/lang-python")).python(),
    "py",
  ),
  language(
    "rust",
    "Rust",
    async () => (await import("@codemirror/lang-rust")).rust(),
    "rs",
  ),
  language("sql", "SQL", async () =>
    (await import("@codemirror/lang-sql")).sql(),
  ),
  language(
    "typescript",
    "TypeScript",
    async (tag) =>
      (await import("@codemirror/lang-javascript")).javascript({
        typescript: true,
        jsx: tag.toLowerCase() === "tsx",
      }),
    "ts",
    "tsx",
  ),
  language("xml", "XML", async () =>
    (await import("@codemirror/lang-xml")).xml(),
  ),
  language(
    "yaml",
    "YAML",
    async () => (await import("@codemirror/lang-yaml")).yaml(),
    "yml",
  ),
]

export function findLanguage(value: string) {
  const name = value.toLowerCase()
  return codeLanguages.find(
    (item) => item.value === name || item.aliases.includes(name),
  )
}
