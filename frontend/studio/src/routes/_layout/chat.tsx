import {
  createFileRoute,
  Navigate,
  useLocation,
  useNavigate,
} from "@tanstack/react-router"
import { MessageSquarePlus } from "lucide-react"
import { useContext, useState } from "react"
import { useTranslation } from "react-i18next"
import { ChatThread } from "@/components/chat/ChatThread"
import { ChatHistoryContext, useChatId } from "@/components/chat/history"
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
  const inChat = useLocation({
    select: (location) => location.pathname === "/chat",
  })
  const [draft] = useState(() => crypto.randomUUID())
  const [attempt, setAttempt] = useState(0)
  if (!import.meta.env.DEV || !user?.is_superuser || !chats)
    return <Navigate to="/records" replace />

  // 离开时地址已切换，旧页面尚未卸载，不能再跳回对话。
  if (!chatId)
    return inChat ? (
      <Navigate to="/chat" replace state={{ chatId: draft }} />
    ) : null
  const current = chats.threads.find((t) => t.id === chatId)
  const title = current?.title ?? t("nav.newChat")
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
      {chats.list.isPending ? (
        <p role="status" className="m-auto">
          {t("note.loading")}
        </p>
      ) : !chats.list.data ? (
        <div role="alert" className="m-auto text-sm">
          {t("chat.loadFailed")}{" "}
          <Button variant="ghost" onClick={() => void chats.list.refetch()}>
            {t("chat.tryAgain")}
          </Button>
        </div>
      ) : (
        <ChatThread
          key={`${chatId}:${attempt}`}
          id={chatId}
          chats={chats}
          reload={() => setAttempt((n) => n + 1)}
        />
      )}
    </section>
  )
}
