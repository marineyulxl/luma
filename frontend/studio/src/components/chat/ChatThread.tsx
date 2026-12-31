import {
  type AssistantRuntime,
  AssistantRuntimeProvider,
  ComposerPrimitive,
  ThreadPrimitive,
  useAui,
  useAuiState,
} from "@assistant-ui/react"
import { useDataStreamRuntime } from "@assistant-ui/react-data-stream"
import { ArrowUp, FileText, Plus, Square } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { NoteLinkDialog } from "@/components/editor/content/NoteLinkDialog"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { getAccessToken, refreshSession } from "@/lib/auth"
import { ChatMessage } from "./ChatMessage"
import type { SaveState, useChatHistory } from "./history"
import { chatPayload, createHistoryAdapter } from "./messages"
import { NotePreview } from "./NotePreview"

export function ChatThread({
  id,
  chats,
  reload,
}: {
  id: string
  chats: ReturnType<typeof useChatHistory>
  reload: () => void
}) {
  const { t } = useTranslation()
  const [state, setState] = useState<SaveState>()
  const [history] = useState(() => createHistoryAdapter(chats, id, setState))
  const runtime: AssistantRuntime = useDataStreamRuntime({
    api: `${import.meta.env.VITE_API_URL ?? ""}/api/v1/ai/chat/stream`,
    protocol: "ui-message-stream",
    adapters: { history },
    headers: async () => ({ Authorization: `Bearer ${getAccessToken()}` }),
    body: async () => chatPayload(runtime.thread.getState().messages),
    onResponse: async (response) => {
      if (response.ok) return
      if (response.status === 401) {
        const refreshed = await refreshSession()
        throw new Error(t(refreshed ? "chat.refreshed" : "chat.login"))
      }
      if (response.status === 409 || response.status === 404)
        throw new Error(t("chat.changed"))
      if (response.status === 503) {
        const data = await response.json().catch(() => null)
        if (data?.code === "ai_unavailable") throw new Error(data.message)
      }
      throw new Error(
        t(response.status === 422 ? "chat.invalid" : "chat.unavailable"),
      )
    },
  })
  useEffect(() => {
    const thread = runtime.thread
    return () => {
      if (thread.getState().isRunning) thread.cancelRun()
    }
  }, [runtime])
  if (state === "loadFailed")
    return (
      <div role="alert" className="m-auto text-sm">
        {t("chat.loadFailed")}{" "}
        <Button variant="ghost" onClick={reload}>
          {t("chat.tryAgain")}
        </Button>
      </div>
    )
  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <ThreadBody />
      {state && state !== "saved" && (
        <div
          className="text-center text-xs text-muted-foreground pb-2"
          role={state === "saving" ? "status" : "alert"}
        >
          {t(`chat.${state}`)}
          {state === "saveFailed" && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void chats.save(id, setState)}
            >
              {t("chat.tryAgain")}
            </Button>
          )}
          {state === "conflict" && (
            <Button variant="ghost" size="sm" onClick={reload}>
              {t("chat.reload")}
            </Button>
          )}
        </div>
      )}
    </AssistantRuntimeProvider>
  )
}

function ThreadBody() {
  const { t } = useTranslation()
  const empty = useAuiState((s) => s.thread.isEmpty)
  const loading = useAuiState((s) => s.thread.isLoading)
  if (loading)
    return (
      <p className="m-auto" role="status">
        {t("note.loading")}
      </p>
    )
  return (
    <ThreadPrimitive.Root className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 sm:px-8 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
      {!empty && (
        <ThreadPrimitive.Viewport className="-mx-4 min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 sm:-mx-8 sm:px-8">
          <div className="mx-auto flex max-w-3xl flex-col gap-7 py-6">
            <ThreadPrimitive.Messages components={{ Message: ChatMessage }} />
          </div>
        </ThreadPrimitive.Viewport>
      )}
      <div
        className={
          empty
            ? "mx-auto my-auto w-full max-w-3xl pt-4 pb-[clamp(1rem,9dvh,6rem)]"
            : "mx-auto w-full max-w-3xl pt-2"
        }
      >
        {empty && (
          <h2 className="mb-7 text-center text-[26px] font-medium tracking-tight sm:text-[30px]">
            {t("chat.welcome")}
          </h2>
        )}
        <ChatComposer />
      </div>
      <p className="mx-auto mt-2 max-w-3xl text-center text-xs leading-5 text-muted-foreground">
        {t("chat.notice")}
      </p>
    </ThreadPrimitive.Root>
  )
}

const maxLength = 2000

function ChatComposer() {
  const { t } = useTranslation()
  const aui = useAui()
  const input = useRef<HTMLTextAreaElement>(null)
  const [note, setNote] = useState<string>()
  const running = useAuiState((s) => s.thread.isRunning)
  const length = useAuiState((s) => s.composer.text.length)
  return (
    <>
      <ComposerPrimitive.Root className="rounded-[18px] border border-black/10 bg-white p-2 shadow-[0_2px_8px_#0000000a,0_5px_18px_#00000007] focus-within:border-black/20 dark:border-white/10 dark:bg-[#303030] dark:focus-within:border-white/25">
        <ComposerPrimitive.Input
          ref={input}
          className="block min-h-12 w-full resize-none px-2.5 pt-2.5 pb-1.5 leading-6 outline-none placeholder:text-muted-foreground"
          maxRows={7}
          maxLength={maxLength}
          aria-label={t("chat.input")}
          placeholder={t("chat.input")}
        />
        <div className="flex items-center gap-1">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                type="button"
                className="size-10 rounded-full"
                aria-label={t("chat.examples")}
                title={t("chat.examples")}
              >
                <Plus className="size-5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="start"
              sideOffset={10}
              className="max-w-[min(22rem,90vw)] rounded-2xl p-1.5"
              onCloseAutoFocus={(event) => {
                event.preventDefault()
                input.current?.focus()
              }}
            >
              <DropdownMenuLabel className="text-xs text-muted-foreground">
                {t("chat.examples")}
              </DropdownMenuLabel>
              {[t("chat.example"), t("chat.explain")].map((prompt) => (
                <DropdownMenuItem
                  key={prompt}
                  className="rounded-xl py-2"
                  disabled={
                    length + (length ? 1 : 0) + prompt.length > maxLength
                  }
                  onSelect={() => {
                    const draft = aui.composer.getState().text
                    aui.composer.setText(draft ? `${draft}\n${prompt}` : prompt)
                  }}
                >
                  {prompt}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="rounded-lg px-2 text-muted-foreground"
            disabled={running}
            onClick={() => setNote("choose")}
          >
            <FileText />
            {t("chat.cite")}
          </Button>
          <div className="flex-1" />
          {running ? (
            <ComposerPrimitive.Cancel asChild>
              <Button
                type="button"
                size="icon"
                className="m-0.5 rounded-full bg-foreground text-background hover:bg-foreground/85"
                aria-label={t("chat.stop")}
                title={t("chat.stop")}
              >
                <Square fill="currentColor" />
              </Button>
            </ComposerPrimitive.Cancel>
          ) : (
            <ComposerPrimitive.Send asChild>
              <Button
                size="icon"
                className="m-0.5 rounded-full bg-foreground text-background hover:bg-foreground/85 disabled:opacity-25"
                aria-label={t("chat.send")}
                title={t("chat.send")}
              >
                <ArrowUp className="size-5" />
              </Button>
            </ComposerPrimitive.Send>
          )}
        </div>
      </ComposerPrimitive.Root>
      {note === "choose" ? (
        <NoteLinkDialog
          heading={t("chat.cite")}
          description={t("chat.chooseHint")}
          onClose={() => setNote(undefined)}
          onSelect={(id) => setNote(id)}
        />
      ) : (
        note && <NotePreview id={note} close={() => setNote(undefined)} />
      )}
    </>
  )
}
