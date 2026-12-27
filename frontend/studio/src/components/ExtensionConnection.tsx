import { useQueryClient } from "@tanstack/react-query"
import { isAxiosError } from "axios"
import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import {
  type ConversationClip,
  IngestionService,
  OrganizationService,
  UsersService,
} from "@/client"
import { listCategories, listSpaces } from "@/components/Sidebar/directoryApi"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

async function options() {
  const spaces = await listSpaces(new AbortController().signal)
  const tags: string[] = []
  let cursor = 0
  do {
    const { data } = await OrganizationService.tagsList({
      query: { cursor, limit: 100 },
    })
    tags.push(...data.items.map((t) => t.name))
    cursor = Number(data.next_cursor)
  } while (cursor)
  return { spaces: spaces.map(({ id, name }) => ({ id, name })), tags }
}

type Request =
  | { kind: "options" }
  | { kind: "categories"; space: string }
  | { kind: "save"; body: ConversationClip }

// The extension can only use this port while this signed-in layout is mounted.
export function ExtensionConnection({
  owner,
  account,
}: {
  owner: string
  account: string
}) {
  const { t } = useTranslation()
  const cache = useQueryClient()
  const [asking, setAsking] = useState(false)
  const channel = useRef<MessagePort | null>(null)
  useEffect(() => {
    function invite(event: MessageEvent) {
      if (
        event.source !== window ||
        event.origin !== location.origin ||
        event.data !== "lingnao:invite" ||
        !event.ports[0] ||
        channel.current
      )
        return
      channel.current = event.ports[0]
      setAsking(true)
    }
    window.addEventListener("message", invite)
    window.postMessage("lingnao:ready", location.origin)
    return () => {
      window.removeEventListener("message", invite)
      channel.current?.postMessage({ kind: "disconnect" })
      channel.current?.close()
      channel.current = null
    }
  }, [])
  function decide(accept: boolean) {
    const port = channel.current
    setAsking(false)
    if (!port) return
    if (!accept) {
      port.postMessage({ kind: "disconnect" })
      port.close()
      channel.current = null
      return
    }
    port.onmessage = async ({
      data,
    }: {
      data: { id: string; request: Request }
    }) => {
      const { id, request } = data
      try {
        const me = (await UsersService.readUserMe()).data
        if (me.id !== owner || channel.current !== port) {
          port.postMessage({ id, error: "account_changed" })
          return
        }
        if (request.kind === "options") {
          port.postMessage({ id, value: await options() })
        } else if (request.kind === "categories") {
          const choices = await listCategories(
            request.space,
            new AbortController().signal,
          )
          port.postMessage({
            id,
            value: choices.map(({ id, name, parent_id }) => ({
              id,
              name,
              parent_id,
            })),
          })
        } else if (
          request.kind === "save" &&
          request.body.account_id === owner
        ) {
          const { data: result } = await IngestionService.saveConversationClip({
            body: request.body,
          })
          port.postMessage({ id, value: result })
          if (result.status === "saved")
            void cache.invalidateQueries({
              predicate: (q) => q.queryKey.includes(owner),
            })
        }
      } catch (err) {
        const response = isAxiosError(err) ? err.response : undefined
        port.postMessage({
          id,
          error:
            response?.status === 401
              ? "account_changed"
              : (response?.data?.code ??
                (response?.status === 422 ? "invalid" : "retry")),
        })
      }
    }
    port.postMessage({ kind: "approved", owner, account })
  }
  return (
    <Dialog
      open={asking}
      onOpenChange={(open) => {
        if (!open) decide(false)
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("extension.connect")}</DialogTitle>
          <DialogDescription>
            {t("extension.description", { account })}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => decide(false)}>
            {t("extension.cancel")}
          </Button>
          <Button onClick={() => decide(true)}>{t("extension.allow")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
