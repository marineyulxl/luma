import { useMutation, useQueryClient } from "@tanstack/react-query"
import {
  createFileRoute,
  Link,
  Navigate,
  useLocation,
} from "@tanstack/react-router"
import { ChevronRight, FileText, SquarePen } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import {
  NoteCount,
  NoteList,
  NoteOrderButton,
  useNoteSummaries,
} from "@/components/NoteList"
import { locationKey, unassigned } from "@/components/placement/outline"
import { usePlacement } from "@/components/placement/PlacementProvider"
import { DirectoryIcon } from "@/components/Sidebar/DirectoryIcon"
import { DirectoryIconPopover } from "@/components/Sidebar/DirectoryIconPopover"
import {
  type DirectoryEditorTarget,
  type DirectoryIcon as DirectoryIconValue,
  saveDirectory,
  uploadIcon,
} from "@/components/Sidebar/directoryApi"
import { Button } from "@/components/ui/button"
import { rememberStudioPage } from "@/lib/lastStudioPage"

export const Route = createFileRoute("/_layout/f/$folderId")({
  component: FolderPage,
})

function FolderPage() {
  const { folderId } = Route.useParams()
  const { ownerId } = usePlacement()
  return <DirectoryDetails key={folderId} ownerId={ownerId} folder={folderId} />
}

function DirectoryDetails({
  ownerId,
  folder,
}: {
  ownerId: string
  folder: string
}) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const resume = useLocation({
    select: (location) => location.state.resumeFolder,
  })
  const { oldest, tree, folders } = usePlacement()
  const notes = useNoteSummaries({ folder, preview: true, oldest })
  const [draft] = useState(() => crypto.randomUUID())
  const titleText = useRef<HTMLSpanElement>(null)
  const [editingTitle, setEditingTitle] = useState(false)
  const iconLayer = useRef<HTMLDivElement>(null)
  const updateIcon = useMutation({
    mutationFn: async ({
      target,
      icon,
      file,
      name,
    }: {
      target: DirectoryEditorTarget
      icon: DirectoryIconValue
      file?: File
      name?: string
    }) => {
      const selectedIcon = file
        ? await uploadIcon(file, crypto.randomUUID())
        : icon
      await saveDirectory(target, {
        name: name ?? target.current?.name ?? "",
        icon: selectedIcon,
        request_id: crypto.randomUUID(),
      })
    },
    onSuccess: () =>
      client.invalidateQueries({ queryKey: ["directory", ownerId] }),
  })
  const current = tree.nodes.get(
    locationKey({ ...unassigned, folder_id: folder }),
  )?.folder
  const ready = !!current
  useEffect(() => {
    if (ready) rememberStudioPage(ownerId, { folder })
  }, [ready, ownerId, folder])
  useEffect(() => {
    if (editingTitle) {
      const element = titleText.current
      if (!element) return
      element.focus()
      const range = document.createRange()
      range.selectNodeContents(element)
      range.collapse(false)
      const selection = window.getSelection()
      selection?.removeAllRanges()
      selection?.addRange(range)
    }
  }, [editingTitle])
  if (!current) {
    if (folders.isSuccess && resume) return <Navigate replace to="/records" />
    return (
      <p role="status" className="p-6">
        {t(folders.isPending ? "folders.loading" : "folders.loadFailed")}
      </p>
    )
  }
  const target = { current }
  const children = tree.childFolders({ ...unassigned, folder_id: folder })
  const empty = notes.isSuccess && !notes.data.pages[0].items.length

  return (
    <section className="directory-detail mx-auto w-full max-w-4xl space-y-9 px-5 py-6 md:px-10 md:py-10">
      <title>{`${current.name} | ${t("brand.name")}`}</title>
      <header className="space-y-3">
        <div className="flex items-center gap-3">
          <fieldset disabled={updateIcon.isPending}>
            <DirectoryIconPopover
              portalContainer={iconLayer}
              icon={current.icon}
              ownerId={ownerId}
              onSelect={(icon) => updateIcon.mutate({ target, icon })}
              onFile={(file) => updateIcon.mutate({ target, icon: null, file })}
            />
          </fieldset>
          <h1
            aria-label={current.name}
            className="me-auto min-w-0 flex-1 text-xl font-semibold md:text-[28px]"
          >
            {editingTitle ? (
              // biome-ignore lint/a11y/useSemanticElements: The title is a plain-text editing host.
              <span
                ref={titleText}
                role="textbox"
                tabIndex={0}
                aria-label={t("folders.name")}
                contentEditable="plaintext-only"
                suppressContentEditableWarning
                className="block w-full break-words outline-none"
                onBlur={(event) => {
                  setEditingTitle(false)
                  // Pasted line breaks can be represented as DOM elements.
                  // biome-ignore lint/performance/useDomNodeTextContent: Preserve separators from pasted lines.
                  const name = event.currentTarget.innerText
                    .replace(/[\r\n]+/g, " ")
                    .trim()
                  if (name && name !== current.name && !updateIcon.isPending) {
                    updateIcon.mutate({ target, icon: current.icon, name })
                  }
                }}
                onKeyDown={(event) => {
                  if (event.nativeEvent.isComposing) return
                  if (event.key === "Escape")
                    event.currentTarget.textContent = current.name
                  else if (event.key !== "Enter") return
                  event.preventDefault()
                  event.currentTarget.blur()
                }}
              >
                {current.name}
              </span>
            ) : (
              <button
                type="button"
                title={current.name}
                disabled={updateIcon.isPending}
                className="max-w-full cursor-text line-clamp-2 [overflow-wrap:anywhere] rounded-sm p-0 text-start focus-visible:outline-2 focus-visible:outline-ring"
                onClick={() => setEditingTitle(true)}
              >
                {current.name}
              </button>
            )}
          </h1>
          <Button asChild className="rounded-lg max-md:h-11">
            <Link
              to="/"
              search={{ folder, draft }}
              title={t("workspace.newInFolder")}
            >
              <SquarePen />
              {t("nav.newNote")}
            </Link>
          </Button>
        </div>
        {updateIcon.isError && (
          <p role="alert" className="text-sm text-destructive">
            {t("folders.saveFailed")}
          </p>
        )}
        {current.description && (
          <p className="text-sm text-muted-foreground">{current.description}</p>
        )}
      </header>
      {children.length > 0 && (
        <section aria-label={t("folders.childFolders")}>
          <h2 className="mb-3 flex items-center gap-2">
            {t("folders.childFolders")}
            <span className="directory-count">{children.length}</span>
          </h2>
          <ul className="directory-folders grid gap-3">
            {children.map((item) => (
              <li key={item.id} className="min-w-0">
                <Link
                  to="/f/$folderId"
                  params={{ folderId: item.id }}
                  title={item.name}
                  className="flex min-h-14 items-center gap-3 rounded-xl border px-4 text-sm font-medium transition-colors"
                >
                  <DirectoryIcon
                    icon={item.icon}
                    ownerId={ownerId}
                    className="size-5 text-lg leading-none text-(--studio-blue)"
                  />
                  <span className="flex-1 truncate">{item.name}</span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="directory-notes" aria-label={t("records.list")}>
        {empty ? (
          <div role="status" className="directory-empty">
            <FileText aria-hidden className="directory-empty-icon" />
            <h2>{t("note.noNotes")}</h2>
            <p>{t("folders.emptyHint", { name: current.name })}</p>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-2 border-b pb-2">
              <h2>{t("workspace.listTitle")}</h2>
              <NoteCount query={notes} compact />
              <div className="ms-auto">
                <NoteOrderButton />
              </div>
            </div>
            <NoteList query={notes} folder={folder} />
          </>
        )}
      </section>
      <div ref={iconLayer} className="contents" />
    </section>
  )
}
