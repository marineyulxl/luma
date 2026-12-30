import type { ThreadMessage } from "@assistant-ui/react"
import { useLocation } from "@tanstack/react-router"
import { createContext, useState } from "react"

declare module "@tanstack/react-router" {
  interface HistoryState {
    chatId?: string
  }
}

export function useChatId() {
  return useLocation({
    select: (location) =>
      location.state.chatId ?? location.state.__TSR_key ?? "initial",
  })
}

// Studio 按账号重新挂载，切换笔记时保留会话，刷新或退出后清空。
export function useChatHistory() {
  const [threads, setThreads] = useState<
    ReadonlyMap<string, readonly ThreadMessage[]>
  >(() => new Map())
  function save(id: string, messages: readonly ThreadMessage[]) {
    setThreads((previous) => {
      const next = new Map(previous)
      next.delete(id)
      next.set(id, messages)
      return next
    })
  }
  return { threads, save, lastId: Array.from(threads.keys())[threads.size - 1] }
}

export const ChatHistoryContext = createContext<ReturnType<
  typeof useChatHistory
> | null>(null)

export function messageText(message: Pick<ThreadMessage, "content">) {
  return message.content
    .map((part) => (part.type === "text" ? part.text : ""))
    .join("")
}

// 仅带上有完整回答的问题，排除中断和失败的轮次。
export function chatPayload(messages: readonly ThreadMessage[]) {
  const turns = []
  let question = ""
  let note: unknown
  const text = (role: "user" | "assistant", value: string) => ({
    role,
    content: [{ type: "text", text: value }],
  })
  for (const message of messages) {
    if (message.role === "user") {
      question = messageText(message)
      note = message.metadata.custom.note
    }
    if (
      question &&
      message.role === "assistant" &&
      message.status.type === "complete" &&
      message.status.reason === "stop"
    ) {
      if (!note)
        turns.push([
          text("user", question),
          text("assistant", messageText(message)),
        ])
      question = ""
    }
  }
  if (!question) throw new Error("Missing chat question")
  const current = text("user", question)
  return note
    ? { messages: [current], note }
    : { messages: [...turns.slice(-6).flat(), current] }
}
