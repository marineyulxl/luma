import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useRouterState } from "@tanstack/react-router"
import { isAxiosError } from "axios"
import { createContext, useState } from "react"
import { z } from "zod"
import { client } from "@/client/client.gen"
import type { messageBody } from "./messages"

declare module "@tanstack/react-router" {
  interface HistoryState {
    chatId?: string
  }
}

export function useChatId() {
  // 离开对话时保留当前内容，直到路由提交并完成旧视图取样。
  return useRouterState({
    select: ({ location, resolvedLocation }) =>
      (location.pathname === "/chat" ? location : resolvedLocation)?.state
        .chatId,
  })
}

const base = "/api/v1/ai/chat/threads"
const auth = {
  security: [{ scheme: "bearer" as const, type: "http" as const }],
  throwOnError: true as const,
}
const summary = z.object({
  id: z.string(),
  title: z.string(),
  updated_at: z.string(),
})
type Summary = z.infer<typeof summary>
type Write = {
  id: string
  parent_id: string | null
  expected_head: string | null
  body: ReturnType<typeof messageBody>
}
type Queue = { items: Write[]; writing?: Promise<void> }

export function useChatHistory(owner: string, enabled: boolean) {
  const cache = useQueryClient()
  const key = ["chat-threads", owner]
  const list = useQuery({
    queryKey: key,
    enabled: import.meta.env.DEV && enabled,
    retry: 1,
    queryFn: async ({ signal }) =>
      z
        .array(summary)
        .parse((await client.get({ ...auth, url: base, signal })).data),
  })
  // Studio 按账号重新挂载。切换会话时仍要等本账号已发出的写入完成。
  const [queues] = useState(() => new Map<string, Queue>())
  const threads = list.data ?? []

  async function flush(id: string) {
    const queue = queues.get(id)
    if (!queue) return
    if (queue.writing) return queue.writing
    async function drain(q: Queue) {
      while (q.items.length) {
        const response = await client.post({
          ...auth,
          url: `${base}/${id}/messages`,
          body: q.items[0],
        })
        const item = summary.parse(response.data)
        q.items.shift()
        await cache.cancelQueries({ queryKey: key })
        cache.setQueryData<Summary[]>(key, (old = []) => [
          item,
          ...old.filter((t) => t.id !== id),
        ])
      }
      queues.delete(id)
    }
    queue.writing = drain(queue)
      .catch((error) => {
        // 冲突的分支不能自动重试。切换回来时重新读取服务器上的最新内容。
        if (isAxiosError(error) && error.response?.status === 409)
          queues.delete(id)
        throw error
      })
      .finally(() => {
        queue.writing = undefined
      })
    return queue.writing
  }

  async function load(id: string) {
    const pending = queues.has(id)
    await flush(id)
    if (!pending && !threads.some((t) => t.id === id)) return null
    return (await client.get({ ...auth, url: `${base}/${id}` })).data
  }

  function append(
    id: string,
    write: Write,
    report: (state: SaveState) => void,
  ) {
    const queue: Queue = queues.get(id) ?? { items: [] }
    queue.items.push(write)
    queues.set(id, queue)
    return save(id, report)
  }

  async function save(id: string, report: (state: SaveState) => void) {
    report("saving")
    try {
      await flush(id)
      report("saved")
    } catch (error) {
      report(
        isAxiosError(error) && error.response?.status === 409
          ? "conflict"
          : "saveFailed",
      )
    }
  }

  return {
    threads,
    lastId: threads[0]?.id,
    list,
    owner,
    load,
    append,
    save,
  }
}

export type SaveState =
  | "saving"
  | "saved"
  | "saveFailed"
  | "loadFailed"
  | "conflict"
export const ChatHistoryContext = createContext<ReturnType<
  typeof useChatHistory
> | null>(null)
