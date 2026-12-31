import { useNavigate } from "@tanstack/react-router"
import { House, MessageCircle } from "lucide-react"
import { useContext } from "react"
import { useTranslation } from "react-i18next"
import { ChatHistoryContext, useChatId } from "@/components/chat/history"
import { SidebarMenuButton, useSidebar } from "@/components/ui/sidebar"
import "./WorkspaceSwitch.css"

export function WorkspaceSwitch({ chat }: { chat: boolean }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const chats = useContext(ChatHistoryContext)
  const switchView = () => {
    const viewTransition = !window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches
    if (chat) return navigate({ to: "/records", viewTransition })
    return navigate({
      to: "/chat",
      state: { chatId: chats?.lastId ?? crypto.randomUUID() },
      viewTransition,
    })
  }
  return (
    <nav
      aria-label={t("nav.switchView")}
      data-chat={chat}
      className="workspace-switch"
    >
      <span className="workspace-indicator" aria-hidden="true" />
      {[
        {
          icon: House,
          label: t("nav.home"),
          active: !chat,
        },
        {
          icon: MessageCircle,
          label: t("nav.chats"),
          active: chat,
        },
      ].map(({ icon: Icon, label, active }) => (
        <button
          key={label}
          type="button"
          title={label}
          aria-label={label}
          aria-pressed={active}
          className="relative flex h-11 items-center rounded-(--radius) px-2 text-sm font-medium text-muted-foreground aria-pressed:text-[var(--studio-ink)] md:h-7.5 group-data-[collapsible=icon]:size-8"
          onClick={() => {
            if (!active) void switchView()
          }}
        >
          <Icon className="size-4 shrink-0" />
          <span className="workspace-label" aria-hidden="true">
            <span>{label}</span>
          </span>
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
        {chats.threads.map(({ id, title }) => (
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
            <span>{title}</span>
          </SidebarMenuButton>
        ))}
        {!chats.list.isPending &&
          !chats.list.isError &&
          !chats.threads.length && (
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
