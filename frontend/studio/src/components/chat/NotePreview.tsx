import { useAui, useAuiState } from "@assistant-ui/react"
import { useQuery } from "@tanstack/react-query"
import { isAxiosError } from "axios"
import { useTranslation } from "react-i18next"
import { z } from "zod"
import { client } from "@/client/client.gen"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import useAuth from "@/hooks/useAuth"

const preview = z.object({
  note_id: z.string(),
  version: z.number().int(),
  title: z.string(),
  text: z.string(),
  truncated: z.boolean(),
  provider: z.enum(["DeepSeek", "OpenAI"]),
  model: z.string(),
})

export function NotePreview({ id, close }: { id: string; close: () => void }) {
  const { t } = useTranslation()
  const { user } = useAuth()
  const aui = useAui()
  const question = useAuiState((s) => s.composer.text)
  const { data, error } = useQuery({
    queryKey: ["chat-preview", user?.id, id],
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async ({ signal }) => {
      const response = await client.get({
        url: `/api/v1/ai/chat/notes/${id}/preview`,
        security: [{ scheme: "bearer", type: "http" }],
        responseType: "json",
        signal,
      })
      return preview.parse(response.data)
    },
  })
  function send() {
    if (!data || !question.trim() || aui.thread.getState().isRunning) return
    const { note_id, version, provider, model } = data
    aui.thread.append({
      role: "user",
      content: [{ type: "text", text: question.trim() }],
      metadata: {
        custom: {
          note: { note_id, version, provider, model, confirmed: true },
          noteTitle: data.title || t("note.untitled"),
        },
      },
    })
    aui.composer.setText("")
    close()
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-2xl sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t("chat.preview")}</DialogTitle>
          <DialogDescription>
            {data
              ? t("chat.scope", { provider: data.provider, model: data.model })
              : t("chat.chooseHint")}
          </DialogDescription>
        </DialogHeader>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {isAxiosError(error) && error.response?.status === 503
              ? error.response.data.message
              : t("chat.noPreview")}
          </p>
        ) : data ? (
          <>
            <div className="min-w-0 rounded-xl bg-muted/60 px-4 py-3">
              <div className="mb-2 truncate text-sm font-medium">
                {data.title || t("note.untitled")}
              </div>
              <div className="max-h-[28dvh] overflow-y-auto whitespace-pre-wrap wrap-anywhere text-sm leading-relaxed">
                {data.text}
              </div>
              {data.truncated && (
                <p className="mt-2 text-xs text-muted-foreground">
                  {t("chat.truncated")}
                </p>
              )}
            </div>
            <textarea
              rows={2}
              className="resize-none rounded-xl border p-3 text-sm focus-visible:outline-ring"
              maxLength={2000}
              aria-label={t("chat.question")}
              placeholder={t("chat.input")}
              value={question}
              onChange={(e) => aui.composer.setText(e.target.value)}
            />
          </>
        ) : (
          <p role="status">{t("note.loading")}</p>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={close}>
            {t("chat.cancel")}
          </Button>
          <Button disabled={!data || !question.trim()} onClick={send}>
            {t("chat.confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
