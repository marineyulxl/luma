import {
  fromThreadMessageLike,
  type ThreadHistoryAdapter,
  type ThreadMessage,
} from "@assistant-ui/react"
import { z } from "zod"
import type { SaveState, useChatHistory } from "./history"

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
  let cited = false
  const text = (role: "user" | "assistant", value: string) => ({
    role,
    content: [{ type: "text", text: value }],
  })
  for (const message of messages) {
    if (message.role === "user") {
      question = messageText(message)
      note = message.metadata.custom.note
      cited = !!message.metadata.custom.noteTitle
    }
    if (
      question &&
      message.role === "assistant" &&
      message.status.type === "complete" &&
      message.status.reason === "stop"
    ) {
      if (!cited && !note)
        turns.push([
          text("user", question),
          text("assistant", messageText(message)),
        ])
      question = ""
    }
  }
  if (!question) throw new Error("Missing chat question")
  if (cited && !note) throw new Error("Missing note confirmation")
  const current = text("user", question)
  return note
    ? { messages: [current], note }
    : { messages: [...turns.slice(-6).flat(), current] }
}

const usage = z.object({
  name: z.literal("usage"),
  data: z.object({
    input: z.number().nullable(),
    output: z.number().nullable(),
    total: z.number().nullable(),
  }),
})
const tool = z.object({
  name: z.literal("tool"),
  data: z.object({ status: z.enum(["hit", "empty", "error"]) }),
})

export function messageStats(message: ThreadMessage) {
  const data = message.metadata.unstable_data ?? []
  return {
    tools: data.flatMap((item) => tool.safeParse(item).data?.data.status ?? []),
    usage: data.flatMap((item) => usage.safeParse(item).data?.data ?? []),
  }
}

const saved = z.object({
  id: z.string(),
  parent_id: z.string().nullable(),
  created_at: z.coerce.date(),
  body: z.discriminatedUnion("role", [
    z.object({
      role: z.literal("user"),
      text: z.string(),
      note_title: z.string().nullable(),
    }),
    z.object({
      role: z.literal("assistant"),
      text: z.string(),
      status: z.enum(["complete", "cancelled", "error"]),
      tools: z.array(tool.shape.data.shape.status),
      usage: z.array(usage.shape.data),
    }),
  ]),
})

const repository = z
  .object({
    head_id: z.string(),
    messages: z.array(saved),
  })
  .transform(({ head_id, messages }) => ({
    headId: head_id,
    messages: messages.map(({ id, parent_id, created_at, body }) => {
      const common = { id, createdAt: created_at, content: body.text }
      const message = fromThreadMessageLike(
        body.role === "user"
          ? {
              ...common,
              role: "user",
              metadata: {
                custom: body.note_title ? { noteTitle: body.note_title } : {},
              },
            }
          : {
              ...common,
              role: "assistant",
              status:
                body.status === "complete"
                  ? { type: "complete", reason: "stop" }
                  : { type: "incomplete", reason: body.status },
              metadata: {
                unstable_data: [
                  ...body.tools.map((status) => ({
                    name: "tool",
                    data: { status },
                  })),
                  ...body.usage.map((data) => ({ name: "usage", data })),
                ],
              },
            },
        id,
        { type: "complete", reason: "stop" },
      )
      return { parentId: parent_id, message }
    }),
  }))

export function messageBody(message: ThreadMessage) {
  const text = messageText(message)
  if (message.role === "user")
    return {
      role: message.role,
      text,
      note_title: message.metadata.custom.noteTitle,
    }
  if (message.role !== "assistant") throw new Error("Unsupported message")
  const s = message.status
  const status =
    s.type === "complete" && s.reason === "stop"
      ? "complete"
      : s.type === "incomplete" && s.reason === "cancelled"
        ? "cancelled"
        : "error"
  return { role: message.role, text, status, ...messageStats(message) }
}

export function createHistoryAdapter(
  chats: ReturnType<typeof useChatHistory>,
  id: string,
  report: (state: SaveState) => void,
): ThreadHistoryAdapter {
  let head: string | null = null
  return {
    scopeId: `${chats.owner}/${id}`,
    async load() {
      try {
        const data = await chats.load(id)
        if (data === null) return { messages: [] }
        const repo = repository.parse(data)
        head = repo.headId
        return repo
      } catch {
        report("loadFailed")
        return { messages: [] }
      }
    },
    async append({ parentId, message }) {
      const write = {
        id: message.id,
        parent_id: parentId,
        expected_head: head,
        body: messageBody(message),
      }
      head = message.id
      await chats.append(id, write, report)
    },
  }
}
