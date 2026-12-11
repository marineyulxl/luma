import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { createFileRoute, Link, Navigate } from "@tanstack/react-router"
import { isAxiosError } from "axios"
import { FileText } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { z } from "zod"
import { OrganizationService } from "@/client"
import { NoteList } from "@/components/NoteList"
import { DirectoryIcon } from "@/components/Sidebar/DirectoryIcon"
import { DirectoryIconPopover } from "@/components/Sidebar/DirectoryIconPopover"
import {
  type DirectoryEditorTarget,
  type DirectoryIcon as DirectoryIconValue,
  directoryKeys,
  listCategories,
  saveDirectory,
  uploadIcon,
} from "@/components/Sidebar/directoryApi"
import { Button } from "@/components/ui/button"
import { useSidebar } from "@/components/ui/sidebar"
import useAuth from "@/hooks/useAuth"
import { rememberStudioPage } from "@/lib/lastStudioPage"

const searchSchema = z.object({
  space: z.uuid().optional().catch(undefined),
  category: z.uuid().optional().catch(undefined),
  edit: z.boolean().optional().catch(undefined),
  resume: z.boolean().optional().catch(undefined),
})

export const Route = createFileRoute("/_layout/records")({
  validateSearch: (search) => searchSchema.parse(search),
  component: Records,
})

function Records() {
  const { t } = useTranslation()
  const { space, category } = Route.useSearch()
  const { user } = useAuth()
  useEffect(() => {
    if (user && !space) rememberStudioPage(user.id)
  }, [user, space])
  if (space && user) {
    return (
      <DirectoryDetails
        key={`${user.id}:${space}:${category ?? ""}`}
        ownerId={user.id}
        space={space}
        category={category}
      />
    )
  }
  return (
    <div className="grid w-full md:grid-cols-[clamp(15rem,24vw,25rem)_minmax(0,1fr)]">
      <title>{`${t("nav.records")} | ${t("brand.name")}`}</title>
      <section aria-label={t("records.list")} className="p-5 md:border-r">
        <h1 className="mb-5 text-xl font-semibold">{t("nav.records")}</h1>
        <NoteList />
      </section>
      <section
        aria-label={t("records.body")}
        className="hidden flex-col items-center justify-center gap-3 text-muted-foreground md:flex"
      >
        <FileText aria-hidden className="size-6" strokeWidth={1.5} />
        <p className="text-sm">{t("records.placeholder")}</p>
      </section>
    </div>
  )
}

function DirectoryDetails({
  ownerId,
  space,
  category,
}: {
  ownerId: string
  space: string
  category?: string
}) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const { edit, resume } = Route.useSearch()
  const { isMobile } = useSidebar()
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
  const spaceQuery = useQuery({
    queryKey: directoryKeys.spaceDetail(ownerId, space),
    queryFn: async ({ signal }) =>
      (
        await OrganizationService.spacesDetail({
          path: { space_id: space },
          signal,
        })
      ).data,
  })
  const categories = useQuery({
    queryKey: directoryKeys.categories(ownerId, space),
    queryFn: ({ signal }) => listCategories(space, signal),
  })
  const selected = category
    ? categories.data?.find((item) => item.id === category)
    : undefined
  const ready = Boolean(
    spaceQuery.data && categories.data && (!category || selected),
  )
  useEffect(() => {
    if (ready) rememberStudioPage(ownerId, { space, category })
  }, [ready, ownerId, space, category])
  useEffect(() => {
    if (edit && ready && !isMobile) setEditingTitle(true)
  }, [edit, ready, isMobile])
  useEffect(() => {
    if (editingTitle) {
      const element = titleText.current
      if (!element) return
      element.focus()
      const range = document.createRange()
      range.selectNodeContents(element)
      if (!edit) range.collapse(false)
      const selection = window.getSelection()
      selection?.removeAllRanges()
      selection?.addRange(range)
    }
  }, [editingTitle, edit])
  if (
    spaceQuery.isError ||
    categories.isError ||
    (category && categories.isSuccess && !selected)
  ) {
    const error = spaceQuery.error ?? categories.error
    const status = isAxiosError(error) ? error.response?.status : null
    if (
      resume &&
      (status === 404 ||
        status === 403 ||
        (category && categories.isSuccess && !selected))
    ) {
      return <Navigate replace to="/records" />
    }
    return (
      <p role="alert" className="p-6 text-sm text-muted-foreground">
        {t("spaces.loadFailed")}
      </p>
    )
  }
  if (!spaceQuery.data || !categories.data) {
    return (
      <p role="status" className="p-6 text-sm text-muted-foreground">
        {t("spaces.loading")}
      </p>
    )
  }
  const currentSpace = spaceQuery.data
  const current = selected ?? currentSpace
  const target: DirectoryEditorTarget = selected
    ? { kind: "category", spaceId: space, current: selected }
    : { kind: "space", current: currentSpace }
  const children = categories.data.filter(
    (item) => item.parent_id === (category ?? null),
  )

  return (
    <section className="mx-auto w-full max-w-4xl space-y-8 p-5 md:p-8">
      <title>{`${current.name} | ${t("brand.name")}`}</title>
      <header className="space-y-3">
        {selected && (
          <Link
            to="/records"
            search={{ space }}
            className="text-sm text-muted-foreground hover:underline"
          >
            {currentSpace.name}
          </Link>
        )}
        <div className="flex flex-wrap items-center gap-3">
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
            className="me-auto min-w-0 flex-1 text-2xl font-semibold"
          >
            {editingTitle ? (
              // biome-ignore lint/a11y/useSemanticElements: The title is a plain-text editing host.
              <span
                ref={titleText}
                role="textbox"
                tabIndex={0}
                aria-label={t("spaces.name")}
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
                disabled={updateIcon.isPending}
                className="block max-w-full cursor-text break-words rounded-sm p-0 text-start focus-visible:outline-2 focus-visible:outline-ring"
                onClick={() => setEditingTitle(true)}
              >
                {current.name}
              </button>
            )}
          </h1>
          <Button asChild>
            <Link to="/" search={{ space, category }}>
              {t("nav.newNote")}
            </Link>
          </Button>
        </div>
        {updateIcon.isError && (
          <p role="alert" className="text-sm text-destructive">
            {t("spaces.saveFailed")}
          </p>
        )}
        {!selected && currentSpace.description && (
          <p className="text-sm text-muted-foreground">
            {currentSpace.description}
          </p>
        )}
      </header>
      <section>
        <h2 className="mb-2 text-sm font-medium">
          {t("spaces.childCategories")}
        </h2>
        {children.length ? (
          <ul className="divide-y border-y">
            {children.map((item) => (
              <li key={item.id}>
                <Link
                  to="/records"
                  search={{ space, category: item.id }}
                  className="flex min-h-11 items-center gap-2 px-2 text-sm hover:bg-accent"
                >
                  <DirectoryIcon icon={item.icon} ownerId={ownerId} />
                  {item.name}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">
            {t("spaces.noCategories")}
          </p>
        )}
      </section>
      <section>
        <h2 className="mb-2 text-sm font-medium">{t("records.list")}</h2>
        <NoteList space={space} category={category} />
      </section>
      <div ref={iconLayer} className="contents" />
    </section>
  )
}
