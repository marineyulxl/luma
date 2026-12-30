import { useNavigate } from "@tanstack/react-router"
import { House, MessageCircle } from "lucide-react"
import { useContext } from "react"
import { useTranslation } from "react-i18next"
import {
  ChatHistoryContext,
  messageText,
  useChatId,
} from "@/components/chat/history"
import { SidebarMenuButton, useSidebar } from "@/components/ui/sidebar"

export function WorkspaceSwitch({ chat }: { chat: boolean }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const chats = useContext(ChatHistoryContext)
  return (
    <nav
      aria-label={t("nav.switchView")}
      className="flex gap-1 px-3 pt-3 pb-1 group-data-[collapsible=icon]:flex-col"
    >
      {[
        {
          icon: House,
          label: t("nav.home"),
          active: !chat,
          enter: () => navigate({ to: "/records" }),
        },
        {
          icon: MessageCircle,
          label: t("nav.chats"),
          active: chat,
          enter: () =>
            navigate({ to: "/chat", state: { chatId: chats?.lastId } }),
        },
      ].map(({ icon: Icon, label, active, enter }) => (
        <button
          key={label}
          type="button"
          title={label}
          aria-label={label}
          aria-pressed={active}
          className="flex h-11 items-center gap-1.5 md:h-7.5 md:py-1.25 rounded-(--radius) px-2 text-sm font-medium text-muted-foreground hover:bg-[var(--studio-hover)] aria-pressed:bg-[var(--studio-selection)] aria-pressed:text-[var(--studio-ink)] group-data-[collapsible=icon]:size-8"
          onClick={() => {
            if (!active) void enter()
          }}
        >
          <Icon className="size-4" />
          <span className="group-data-[collapsible=icon]:hidden">{label}</span>
        </button>
      ))}
    </nav>
  )
}

export function ChatNavigation() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const chats = useContext(ChatHistoryContext)
  const chatId = useChatId()
  const { isMobile, open, setOpenMobile } = useSidebar()
  if (!chats || (!isMobile && !open)) return null
  return (
    <nav
      aria-label={t("chat.history")}
      className="flex min-h-0 flex-1 flex-col px-3 pb-2"
    >
      <h2 className="px-2 pt-4 pb-2 text-xs font-medium text-muted-foreground">
        {t("chat.history")}
      </h2>
      <div className="chat-history-list min-h-0 flex-1 overflow-y-auto">
        {Array.from(chats.threads)
          .reverse()
          .map(([id, messages]) => (
            <SidebarMenuButton
              key={id}
              className="my-0.5 h-11 shrink-0 md:my-0 md:h-7.5 md:py-1.25"
              isActive={id === chatId}
              aria-current={id === chatId ? "page" : undefined}
              onClick={() => {
                if (isMobile) setOpenMobile(false)
                void navigate({ to: "/chat", state: { chatId: id } })
              }}
            >
              <span>{messageText(messages[0])}</span>
            </SidebarMenuButton>
          ))}
        {!chats.threads.size && (
          <p className="px-2 py-1.5 text-sm text-muted-foreground">
            {t("chat.empty")}
          </p>
        )}
      </div>
      <p className="px-2 pt-3 text-xs leading-5 text-muted-foreground">
        {t("chat.memory")}
      </p>
    </nav>
  )
}
