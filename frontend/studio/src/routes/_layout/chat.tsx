import { createFileRoute, Navigate, useNavigate } from "@tanstack/react-router"
import { MessageSquarePlus } from "lucide-react"
import { useContext } from "react"
import { useTranslation } from "react-i18next"
import { ChatThread } from "@/components/chat/ChatThread"
import {
  ChatHistoryContext,
  messageText,
  useChatId,
} from "@/components/chat/history"
import { Button } from "@/components/ui/button"
import { SidebarTrigger } from "@/components/ui/sidebar"
import useAuth from "@/hooks/useAuth"

export const Route = createFileRoute("/_layout/chat")({ component: ChatPage })

function ChatPage() {
  const { user } = useAuth()
  const { t } = useTranslation()
  const navigate = useNavigate()
  const chats = useContext(ChatHistoryContext)
  const chatId = useChatId()
  if (!import.meta.env.DEV || !user?.is_superuser || !chats)
    return <Navigate to="/records" replace />

  const current = chats.threads.get(chatId)
  const title = current?.[0] ? messageText(current[0]) : t("nav.newChat")
  return (
    <section className="flex h-full min-h-0 flex-col bg-[var(--studio-paper)]">
      <title>{`${t("nav.chats")} | ${t("brand.name")}`}</title>
      <header className="flex shrink-0 items-center gap-2 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-3 md:px-8 md:pt-6 md:pb-5">
        <SidebarTrigger className="md:hidden" aria-label={t("nav.toggle")} />
        <h1 className="flex-1 truncate text-sm leading-8 font-medium md:max-w-lg">
          {current ? title : <span className="md:sr-only">{title}</span>}
        </h1>
        <Button
          className="md:hidden"
          variant="ghost"
          size="icon-sm"
          aria-label={t("nav.newChat")}
          onClick={() =>
            void navigate({
              to: "/chat",
              state: { chatId: crypto.randomUUID() },
            })
          }
        >
          <MessageSquarePlus />
        </Button>
      </header>
      <ChatThread
        key={chatId}
        initialMessages={current}
        onSettled={(messages) => chats.save(chatId, messages)}
      />
    </section>
  )
}
