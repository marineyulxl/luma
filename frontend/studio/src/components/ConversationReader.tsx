import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { IngestionService } from "@/client"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import useAuth from "@/hooks/useAuth"
import { renderLayout } from "./conversationLayout"
import { HtmlSnapshot } from "./HtmlSnapshot"
import { MessageText } from "./MessageText"

function roleKey(role: string) {
  return role === "assistant"
    ? "reader.ai"
    : role === "user"
      ? "reader.me"
      : "reader.unknown"
}

export function MessageResults({
  term,
  tag,
  setTarget,
}: {
  term: string
  tag?: string
  setTarget: (target: { note: string; message: string }) => void
}) {
  const { user } = useAuth()
  const { t } = useTranslation()

  const hits = useInfiniteQuery({
    queryKey: ["messages", user?.id, term, tag],
    enabled: !!user && !!term,
    initialPageParam: 0,
    queryFn: async ({ pageParam, signal }) =>
      (
        await IngestionService.searchMessages({
          query: { q: term, tag_id: tag, offset: pageParam },
          signal,
        })
      ).data,
    getNextPageParam: (last, all) =>
      last.length === 10 ? all.length * 10 : undefined,
  })
  if (!term) return null
  return (
    <>
      {hits.isError && <p role="alert">{t("reader.error")}</p>}
      {!!hits.data?.pages[0]?.length && (
        <>
          <h3 className="note-group">{t("reader.matches")}</h3>
          {hits.data.pages.flat().map((hit) => (
            <button
              key={hit.message_id}
              type="button"
              className="note-row block w-full min-w-0 rounded-lg px-3 py-2 text-start hover:bg-muted"
              onClick={() =>
                setTarget({ note: hit.note_id, message: hit.message_id })
              }
            >
              <span className="block min-w-0">
                <span className="block truncate text-sm font-medium">
                  {hit.title || t("note.untitled")} · {t(roleKey(hit.role))}
                </span>
                <span className="line-clamp-2 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                  {hit.excerpt}
                </span>
              </span>
            </button>
          ))}
          {hits.hasNextPage && (
            <button
              type="button"
              className="p-3 text-sm"
              disabled={hits.isFetchingNextPage}
              onClick={() => hits.fetchNextPage()}
            >
              {t("reader.more")}
            </button>
          )}
          <h3 className="note-group">{t("reader.notes")}</h3>
        </>
      )}
    </>
  )
}

export function ConversationReader({
  note,
  message,
  close,
}: {
  note: string
  message?: string
  close: () => void
}) {
  const { user } = useAuth()
  const { t } = useTranslation()
  const [selected, select] = useState(message)
  const viewport = useRef<HTMLDivElement>(null)
  const query = useQuery({
    queryKey: ["conversation", user?.id, note],
    enabled: !!user,
    queryFn: async ({ signal }) =>
      (
        await IngestionService.readConversation({
          path: { content_id: note },
          signal,
        })
      ).data,
  })
  useEffect(() => {
    if (selected && query.data)
      viewport.current
        ?.querySelector(`[data-turn="${selected}"]`)
        ?.scrollIntoView({ block: "center" })
  }, [selected, query.data])
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <DialogContent
        aria-describedby={undefined}
        className="flex max-h-[88dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl"
      >
        <DialogTitle className="truncate border-b py-5 ps-6 pe-12">
          {query.data?.[0]?.title || t("reader.open")}
        </DialogTitle>
        <div
          ref={viewport}
          className="overflow-y-auto overscroll-contain px-3 pb-5 sm:px-6"
        >
          {query.isPending && (
            <p role="status" className="p-4">
              {t("reader.loading")}
            </p>
          )}
          {query.isError && (
            <p role="alert" className="p-4">
              {t("reader.error")}
            </p>
          )}
          {query.data?.map((fragment) => {
            const parents = new Map(
              fragment.messages.flatMap((m) =>
                m.external_id ? [[m.external_id, m.id] as const] : [],
              ),
            )
            const children = new Map<string, string[]>()
            for (const m of fragment.messages)
              if (m.parent_id) {
                const ids = children.get(m.parent_id) ?? []
                ids.push(m.id)
                children.set(m.parent_id, ids)
              }
            return (
              <section key={fragment.id}>
                <p className="px-3 py-4 text-xs text-muted-foreground">
                  {fragment.platform} · {t("reader.fragment")}{" "}
                  {new Date(fragment.captured_at).toLocaleString()} ·{" "}
                  {fragment.messages.length} {t("reader.count")}
                </p>
                {!children.size && (
                  <p className="px-3 pb-3 text-xs text-muted-foreground">
                    {t("reader.noTree")}
                  </p>
                )}
                {fragment.messages.map((m) => {
                  const parent = m.parent_id && parents.get(m.parent_id)
                  const replies = m.external_id
                    ? children.get(m.external_id)
                    : undefined
                  return (
                    <div key={m.id}>
                      {m.gap && (
                        <p className="my-3 text-center text-xs text-muted-foreground">
                          {t("reader.gap")}
                        </p>
                      )}
                      <article
                        data-turn={m.id}
                        aria-current={selected === m.id}
                        className="mb-3 rounded-xl p-4 aria-[current=true]:ring-2 aria-[current=true]:ring-primary/60 data-[self=true]:bg-muted"
                        data-self={m.role === "user"}
                      >
                        <div className="mb-2 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                          <strong className="text-foreground">
                            {t(roleKey(m.role))}
                          </strong>
                          {m.occurred_at &&
                            new Date(m.occurred_at).toLocaleString()}
                          {parent ? (
                            <button
                              type="button"
                              className="underline"
                              onClick={() => select(parent)}
                            >
                              {t("reader.parent")}
                            </button>
                          ) : m.parent_id ? (
                            t("reader.absent")
                          ) : null}
                          {replies?.map((id, i) => (
                            <button
                              key={id}
                              type="button"
                              className="underline"
                              onClick={() => select(id)}
                            >
                              {t("reader.reply")} {i + 1}
                            </button>
                          ))}
                        </div>
                        {m.html ? (
                          <HtmlSnapshot html={m.html} />
                        ) : m.layout?.length ? (
                          <div
                            ref={(el) => {
                              if (el)
                                el.replaceChildren(
                                  renderLayout(m.text, m.layout),
                                )
                            }}
                          />
                        ) : (
                          <MessageText text={m.text} />
                        )}
                        {m.missing_media && (
                          <p className="text-xs text-muted-foreground">
                            {t("reader.media")}
                          </p>
                        )}
                      </article>
                    </div>
                  )
                })}
              </section>
            )
          })}
        </div>
      </DialogContent>
    </Dialog>
  )
}
