import { z } from "zod"

const lastPageSchema = z.union([
  z.object({ note: z.uuid(), draft: z.uuid().optional() }),
  z.object({ space: z.uuid(), category: z.uuid().optional() }),
])

type LastStudioPage = z.infer<typeof lastPageSchema>

export function readLastStudioPage(ownerId: string) {
  try {
    const raw = localStorage.getItem(`luma:last-studio-page:${ownerId}`)
    return raw ? lastPageSchema.safeParse(JSON.parse(raw)).data : undefined
  } catch {
    return undefined
  }
}

export function rememberStudioPage(ownerId: string, page?: LastStudioPage) {
  try {
    const key = `luma:last-studio-page:${ownerId}`
    if (page) localStorage.setItem(key, JSON.stringify(page))
    else localStorage.removeItem(key)
  } catch {
    // Storage may be unavailable in restricted browser sessions.
  }
}
