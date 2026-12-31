import {
  ActionBarPrimitive,
  MessagePrimitive,
  useAuiState,
} from "@assistant-ui/react"
import { Check, Copy, RotateCcw, Search } from "lucide-react"
import { useTranslation } from "react-i18next"
import Markdown from "react-markdown"
import remarkGfm from "remark-gfm"
import { z } from "zod"
import { Button } from "@/components/ui/button"
import { messageStats, messageText } from "./messages"
import "./chat.css"

export function ChatMessage() {
  const { t } = useTranslation()
  const message = useAuiState((s) => s.message)
  const cited = useAuiState(
    (s) => !!s.thread.messages[s.message.index - 1]?.metadata.custom.noteTitle,
  )
  const title = message.metadata.custom.noteTitle
  const text = messageText(message)
  if (message.role !== "assistant")
    return (
      <MessagePrimitive.Root className="group/question ms-auto flex max-w-[88%] flex-col items-end sm:max-w-[75%]">
        {typeof title === "string" && (
          <span className="mb-2 max-w-full truncate text-xs text-muted-foreground">
            {t("chat.cited", { title })}
          </span>
        )}
        <div className="max-w-full rounded-[22px] bg-[#f3f3f3] px-4 py-2.5 whitespace-pre-wrap wrap-anywhere text-foreground dark:bg-[#303030] dark:text-[#f1f1f1]">
          {text}
        </div>
        <ActionBarPrimitive.Copy asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            className="mt-1 -mb-5 rounded-full text-muted-foreground pointer-fine:opacity-0 group-hover/question:opacity-100 focus-visible:opacity-100"
            aria-label={t("chat.copyQuestion")}
            title={t("chat.copyQuestion")}
          >
            {message.isCopied ? <Check /> : <Copy />}
          </Button>
        </ActionBarPrimitive.Copy>
      </MessagePrimitive.Root>
    )

  const status = message.status
  const running = status.type === "running"
  const complete = status.type === "complete" && status.reason === "stop"
  const stopped = status.type === "incomplete" && status.reason === "cancelled"
  const detail =
    status.type === "incomplete" && status.reason === "error"
      ? z.object({ message: z.string() }).safeParse(status.error).data?.message
      : undefined
  const error =
    detail?.includes("[DONE]") || detail === "Failed to fetch"
      ? undefined
      : detail
  const { tools, usage: counts } = messageStats(message)
  const count = (key: "input" | "output" | "total") =>
    counts.some((row) => row[key] === null) || !counts.length
      ? "—"
      : counts.reduce((sum, row) => sum + (row[key] ?? 0), 0)
  return (
    <MessagePrimitive.Root className="min-w-0">
      {!!tools.length && (
        <div className="mb-2 flex items-center gap-2 text-xs text-muted-foreground">
          <Search className="size-3.5" />
          {cited
            ? t("chat.noteSearch")
            : tools
                .map((result) =>
                  t(result === "empty" ? "chat.emptyResult" : `chat.${result}`),
                )
                .join(" · ")}
        </div>
      )}
      {running && !text && (
        <p role="status" className="text-sm text-muted-foreground">
          {t("chat.thinking")}
        </p>
      )}
      <div className="chat-markdown">
        <Markdown
          remarkPlugins={[remarkGfm]}
          skipHtml
          components={{
            img: ({ alt }) => <span>{alt}</span>,
            a: ({ href, children }) => (
              <a href={href} target="_blank" rel="noreferrer">
                {children}
              </a>
            ),
          }}
        >
          {text}
        </Markdown>
      </div>
      {!running && !complete && (
        <p
          className="mt-2 text-sm text-muted-foreground"
          role={stopped ? "status" : "alert"}
        >
          {stopped ? t("chat.stopped") : error || t("chat.incomplete")}
        </p>
      )}
      {!running && (
        <div className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
          {text && (
            <ActionBarPrimitive.Copy asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t("chat.copy")}
                title={t("chat.copy")}
                className="rounded-full"
              >
                {message.isCopied ? <Check /> : <Copy />}
              </Button>
            </ActionBarPrimitive.Copy>
          )}
          {message.isLast && !cited && (
            <ActionBarPrimitive.Reload asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                className="rounded-full"
                aria-label={t("chat.retry")}
                title={t("chat.retry")}
              >
                <RotateCcw />
              </Button>
            </ActionBarPrimitive.Reload>
          )}
          {complete && (
            <span>
              {t("chat.tokens", {
                input: count("input"),
                output: count("output"),
                total: count("total"),
              })}
            </span>
          )}
        </div>
      )}
    </MessagePrimitive.Root>
  )
}
