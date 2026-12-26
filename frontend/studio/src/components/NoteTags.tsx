import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Check, Pencil, Plus, Tags, Trash2 } from "lucide-react"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { OrganizationService as api, type TagDetail } from "@/client"
import { usePlacement } from "@/components/placement/PlacementProvider"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { getApiErrorMessage } from "@/utils"

function useTags() {
  const { ownerId } = usePlacement()
  return useQuery({
    queryKey: ["tags", ownerId],
    staleTime: 30000,
    queryFn: async ({ signal }) => {
      const tags: TagDetail[] = []
      let cursor = 0
      for (;;) {
        const { data } = await api.tagsList({
          query: { cursor, limit: 100 },
          signal,
        })
        tags.push(...data.items)
        if (!data.next_cursor) return tags
        cursor = Number(data.next_cursor)
      }
    },
  })
}

function Dot({ color }: { color: string }) {
  return (
    <span
      className="inline-block size-2.5 shrink-0 rounded-full"
      style={{ backgroundColor: color }}
    />
  )
}

export function useTagFilter() {
  const { data: tags } = useTags()
  const [selected, setSelected] = useState<string>()
  const tag = tags?.find((item) => item.id === selected)
  const { t } = useTranslation()
  const filter = tags?.length ? (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant={tag ? "secondary" : "ghost"}
          size="sm"
          aria-label={t("library.filter")}
          title={tag?.name ?? t("library.filter")}
          className="min-w-8 max-w-28 shrink px-2"
        >
          {tag ? (
            <>
              <Dot color={tag.color} />
              <span className="truncate">{tag.name}</span>
            </>
          ) : (
            <Tags />
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="max-h-80 max-w-64 overflow-y-auto"
      >
        <DropdownMenuItem onSelect={() => setSelected(undefined)}>
          {t("library.all")}
          {!tag && <Check className="ms-auto" />}
        </DropdownMenuItem>
        {tags.map((item) => (
          <DropdownMenuItem key={item.id} onSelect={() => setSelected(item.id)}>
            <Dot color={item.color} />
            <span className="truncate">{item.name}</span>
            {tag?.id === item.id && <Check className="ms-auto" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  ) : null
  return { tag: tag?.id, filter }
}

const defaults = [
  "#2563eb",
  "#0d9488",
  "#16a34a",
  "#ca8a04",
  "#e05229",
  "#e11d48",
  "#9333ea",
  "#64748b",
]
export function NoteTags({ id }: { id: string }) {
  const { ownerId } = usePlacement()
  const { t } = useTranslation()
  const cache = useQueryClient()
  const tags = useTags()
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<TagDetail>()
  const [name, setName] = useState("")
  const [color, setColor] = useState(defaults[0])
  const key = ["note-tags", ownerId, id]
  const path = { content_id: id }
  const assigned = useQuery({
    queryKey: key,
    queryFn: async ({ signal }) => (await api.noteTags({ path, signal })).data,
  })
  const has = (item: TagDetail) => assigned.data?.includes(item.id) ?? false
  function edit(item?: TagDetail) {
    setEditing(item)
    setName(item?.name ?? "")
    setColor(item?.color ?? defaults[0])
  }
  async function assign(tag_id: string, value: boolean) {
    const { data } = await api.setNoteTag({
      path: { ...path, tag_id },
      query: { assigned: value },
    })
    cache.setQueryData(key, data)
  }
  const action = useMutation({
    mutationFn: async (task: () => Promise<void>) => task(),
    onError: (err) => toast.error(getApiErrorMessage(err)),
    onSettled: async () => {
      await Promise.all(
        ["tags", "note-tags", "notes"].map((prefix) =>
          cache.invalidateQueries({ queryKey: [prefix, ownerId] }),
        ),
      )
    },
  })
  const busy = action.isPending || !assigned.data
  return (
    <>
      <div className="flex flex-wrap items-center gap-1.5 px-2 py-1 text-xs">
        {tags.data?.filter(has).map((item) => (
          <button
            key={item.id}
            type="button"
            className="inline-flex max-w-44 items-center gap-1.5 rounded-md px-2 py-1"
            style={{ backgroundColor: `${item.color}1c` }}
            onClick={() => setOpen(true)}
          >
            <Dot color={item.color} />
            <span className="truncate">{item.name}</span>
          </button>
        ))}
        <button
          type="button"
          className="inline-flex items-center gap-1 rounded-md px-1 py-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          onClick={() => setOpen(true)}
        >
          <Plus className="size-3.5" />
          {t("library.add")}
        </button>
      </div>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next)
          if (!next) edit()
        }}
      >
        <DialogContent
          className="max-h-[85dvh] max-w-md overflow-y-auto"
          aria-describedby={undefined}
        >
          <DialogTitle>{t("library.manage")}</DialogTitle>
          {tags.isError || assigned.isError ? (
            <button
              type="button"
              onClick={() => {
                void tags.refetch()
                void assigned.refetch()
              }}
            >
              {t("library.unavailable")}
            </button>
          ) : null}
          <form
            className="grid gap-3"
            onSubmit={(event) => {
              event.preventDefault()
              if (!name.trim() || busy) return
              action.mutate(async () => {
                const body = { name: name.trim(), color }
                if (editing)
                  await api.tagsUpdate({
                    path: { tag_id: editing.id },
                    body: { ...body, expected_updated_at: editing.updated_at },
                  })
                else {
                  const { data } = await api.tagsCreate({
                    body: { ...body, request_id: crypto.randomUUID() },
                  })
                  await assign(data.id, true)
                }
                edit()
              })
            }}
          >
            <Input
              value={name}
              aria-label={t("library.tagName")}
              placeholder={t("library.tagName")}
              onChange={(e) => setName(e.target.value)}
              disabled={busy}
            />
            <div className="flex flex-wrap items-center gap-2">
              {defaults.map((c) => (
                <button
                  type="button"
                  key={c}
                  aria-label={c}
                  aria-pressed={c === color}
                  className="grid size-6 place-items-center rounded-full"
                  style={{ backgroundColor: c }}
                  onClick={() => setColor(c)}
                >
                  {color === c && <Check className="size-4 text-white" />}
                </button>
              ))}
              <input
                type="color"
                value={color}
                className="size-7 cursor-pointer"
                aria-label={t("library.color")}
                onChange={(e) => setColor(e.target.value)}
              />
            </div>
            <div className="flex items-center gap-2">
              {editing && (
                <>
                  <Button
                    type="button"
                    variant="ghost"
                    className="text-destructive"
                    disabled={busy}
                    title={t("library.delete")}
                    aria-label={t("library.delete")}
                    onClick={() => {
                      if (
                        window.confirm(
                          t("library.confirm", { name: editing.name }),
                        )
                      )
                        action.mutate(async () => {
                          await api.tagsDelete({
                            path: { tag_id: editing.id },
                            query: { expected_updated_at: editing.updated_at },
                          })
                          edit()
                        })
                    }}
                  >
                    <Trash2 />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => edit()}
                  >
                    {t("library.cancel")}
                  </Button>
                </>
              )}
              <Button
                type="submit"
                className="ms-auto"
                disabled={busy || !name.trim()}
              >
                {t(editing ? "library.save" : "library.newTag")}
              </Button>
            </div>
          </form>
          {!!tags.data?.length && (
            <div className="max-h-56 overflow-auto border-t pt-2">
              {tags.data.map((item) => (
                <div key={item.id} className="flex gap-1">
                  <Button
                    variant="ghost"
                    className="min-w-0 flex-1 justify-start"
                    disabled={busy}
                    aria-pressed={has(item)}
                    onClick={() =>
                      action.mutate(() => assign(item.id, !has(item)))
                    }
                  >
                    <Dot color={item.color} />
                    <span className="truncate">{item.name}</span>
                    {has(item) && <Check className="ms-auto" />}
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    disabled={busy}
                    aria-label={`${t("library.edit")} ${item.name}`}
                    onClick={() => edit(item)}
                  >
                    <Pencil />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
