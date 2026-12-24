import * as Popover from "@radix-ui/react-popover"
import {
  Check,
  ChevronDown,
  ChevronRight,
  FileText,
  Folder,
  FolderMinus,
  FolderOpen,
  Plus,
  Search,
  X,
} from "lucide-react"
import { useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { OrganizationService } from "@/client"
import { DirectoryIcon } from "@/components/Sidebar/DirectoryIcon"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { getApiErrorMessage } from "@/utils"
import {
  type Destination,
  type Location,
  locationKey,
  unassigned,
} from "./outline"
import { usePlacement } from "./PlacementProvider"

type Options = {
  current: Location
  noteId?: string
  categoryId?: string
  choose: (to: Location) => void
}
function Picker({
  current,
  noteId,
  categoryId,
  choose,
  close,
  create,
}: Options & { close: () => void; create: () => void }) {
  const { tree, ownerId, failed, loading, reload } = usePlacement()
  const { t } = useTranslation()
  const [query, setQuery] = useState("")
  const [folded, setFolded] = useState(new Set<string>())
  const [index, setIndex] = useState(0)
  const list = useRef<HTMLDivElement>(null)
  const q = query.trim().toLowerCase()
  const results: {
    node: Destination
    depth: number
    path: string
    expand: boolean
  }[] = []
  function allowed(node: Destination) {
    if (categoryId)
      return (
        node.location.space_id === current.space_id &&
        !node.note &&
        node.location.category_id !== categoryId
      )
    return !node.note || node.note.id !== noteId
  }
  function walk(node: Destination, depth: number, path: string) {
    const children = tree.children(node.location).filter(allowed)
    if (!q || node.name.toLowerCase().includes(q))
      results.push({
        node,
        depth,
        path,
        expand: children.length > 0,
      })
    if (q || !folded.has(node.key))
      for (const child of children)
        walk(
          child,
          depth + 1,
          q ? [path, node.name].filter(Boolean).join(" / ") : "",
        )
  }
  for (const root of tree.children(unassigned))
    if (root.space && allowed(root)) walk(root, 0, "")
  const title = t(noteId || categoryId ? "placement.move" : "placement.choose")
  return (
    <div className="place-picker">
      <div className="flex items-center justify-between ps-2 pb-2 font-semibold">
        <span>{title}</span>
        <button type="button" onClick={close} aria-label={t("placement.close")}>
          <X />
        </button>
      </div>
      <label className="place-search">
        <Search />
        <input
          type="search"
          aria-label={t(
            categoryId ? "placement.findCategory" : "placement.find",
          )}
          placeholder={t(
            categoryId ? "placement.findCategory" : "placement.find",
          )}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setIndex(0)
            list.current?.scrollTo(0, 0)
          }}
          onKeyDown={(e) => {
            if (
              !results.length ||
              e.nativeEvent.isComposing ||
              failed ||
              loading
            )
              return
            if (e.key === "Enter" && results[index])
              choose(results[index].node.location)
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault()
              const next =
                (index + (e.key === "ArrowDown" ? 1 : -1) + results.length) %
                results.length
              setIndex(next)
              list.current?.children[next]?.scrollIntoView({ block: "nearest" })
            }
          }}
        />
      </label>
      {!q && !categoryId && (
        <button
          className="place-none"
          type="button"
          onClick={() => choose(unassigned)}
        >
          <FolderMinus />
          {t("placement.loose")}
          {!locationKey(current) && <Check className="place-check" />}
        </button>
      )}
      <p className="border-t px-2 pt-2 pb-1 text-xs text-muted-foreground">
        {t(q ? "placement.results" : "nav.spaces")}
      </p>
      <div className="place-results" ref={list}>
        {failed ? (
          <button type="button" onClick={() => void reload()}>
            {t("spaces.loadFailed")} {t("spaces.retry")}
          </button>
        ) : loading ? (
          <p role="status">{t("spaces.loading")}</p>
        ) : results.length === 0 ? (
          <p>{t(q ? "workspace.noResults" : "spaces.empty")}</p>
        ) : (
          results.map(({ node, depth, expand, path }, i) => (
            <div
              className="place-result"
              key={node.key}
              data-highlight={index === i}
              style={{ paddingInlineStart: q ? 5 : Math.min(depth, 6) * 16 }}
              onPointerMove={() => setIndex(i)}
            >
              {!q &&
                (expand ? (
                  <button
                    type="button"
                    className="place-toggle"
                    aria-label={node.name}
                    aria-expanded={!folded.has(node.key)}
                    onClick={() => {
                      const next = new Set(folded)
                      if (!next.delete(node.key)) next.add(node.key)
                      setFolded(next)
                      setIndex(0)
                    }}
                  >
                    <ChevronRight />
                  </button>
                ) : (
                  <span className="w-6 shrink-0" />
                ))}
              <button
                className="place-option"
                type="button"
                title={tree.label(node.location)}
                onClick={() => choose(node.location)}
              >
                {node.note ? (
                  <FileText />
                ) : node.space ? (
                  <DirectoryIcon icon={node.space.icon} ownerId={ownerId} />
                ) : (
                  <Folder />
                )}
                <span className="min-w-0 truncate">
                  {node.name}
                  {path && (
                    <small className="block truncate text-muted-foreground">
                      {path}
                    </small>
                  )}
                </span>
                {locationKey(current) === node.key && (
                  <Check className="place-check" />
                )}
              </button>
            </div>
          ))
        )}
      </div>
      {!categoryId && (
        <button type="button" className="place-create" onClick={create}>
          <Plus />
          {t("spaces.newSpace")}
        </button>
      )}
    </div>
  )
}

function restoreFocus(event: Event) {
  const input = document.querySelector<HTMLInputElement>(
    '[data-create-directory="space"] input',
  )
  if (input) {
    event.preventDefault()
    input.focus()
  }
}
function focusSearch(event: Event) {
  event.preventDefault()
  document.querySelector<HTMLInputElement>(".place-picker input")?.focus()
}
export function LocationButton(props: Options & { disabled: boolean }) {
  const { t } = useTranslation()
  const { moving, tree, startSpace } = usePlacement()
  const [open, setOpen] = useState(false)
  const assigned = !!locationKey(props.current)
  const caption = t(assigned ? "placement.move" : "placement.choose")
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        className="placement-button"
        aria-label={caption}
        title={tree.label(props.current) || caption}
        disabled={props.disabled || moving}
      >
        <FolderOpen />
        {!assigned && <span>{caption}</span>}
        <ChevronDown />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="placement-pop"
          sideOffset={8}
          collisionPadding={10}
          align="start"
          aria-label={caption}
          onOpenAutoFocus={focusSearch}
          onCloseAutoFocus={restoreFocus}
        >
          <Picker
            {...props}
            close={() => setOpen(false)}
            choose={(loc) => {
              setOpen(false)
              props.choose(loc)
            }}
            create={() => {
              setOpen(false)
              startSpace(props.choose)
            }}
          />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
export function MoveDialog() {
  const { target, setTarget, move, startSpace, tree, reload, reveal } =
    usePlacement()
  const { t } = useTranslation()
  if (!target) return null
  function close() {
    setTarget(undefined)
  }
  const category = "parent_id" in target ? target : undefined
  const choose = async (loc: Location) => {
    close()
    if ("location_version" in target) return move(target, loc)
    if (target.parent_id === loc.category_id) return
    const siblings = tree
      .children(loc)
      .flatMap((n) =>
        !n.note && n.location.category_id ? [n.location.category_id] : [],
      )
    try {
      await OrganizationService.categoriesUpdate({
        path: { category_id: target.id },
        body: {
          parent_id: loc.category_id,
          expected_updated_at: target.updated_at,
          expected_target_order: siblings,
        },
      })
      reveal(loc)
    } catch (error) {
      toast.error(getApiErrorMessage(error, t("placement.failed")))
    } finally {
      await reload()
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v) close()
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="gap-0 rounded-2xl p-0 sm:max-w-sm"
        aria-describedby={undefined}
        onOpenAutoFocus={focusSearch}
        onCloseAutoFocus={restoreFocus}
      >
        <DialogTitle className="sr-only">{t("placement.move")}</DialogTitle>
        <Picker
          current={
            "parent_id" in target
              ? {
                  ...unassigned,
                  space_id: target.space_id,
                  category_id: target.parent_id,
                }
              : target
          }
          categoryId={category?.id}
          noteId={category ? undefined : target.id}
          choose={choose}
          close={close}
          create={() => {
            close()
            if ("location_version" in target)
              startSpace((loc) => void move(target, loc))
          }}
        />
      </DialogContent>
    </Dialog>
  )
}
