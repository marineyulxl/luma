import { useEffect, useRef, useState } from "react"
import { z } from "zod"

const preference = z.object({
  expanded: z.array(z.uuid()),
  active: z.uuid().optional(),
})

// PlacementProvider remounts when the signed-in account changes.
export function useDirectoryExpansion(ownerId: string, activeId?: string) {
  const key = `luma:directory:${ownerId}`
  const [saved] = useState(() => {
    try {
      return preference.safeParse(
        JSON.parse(localStorage.getItem(key) ?? "null"),
      ).data
    } catch {
      return undefined
    }
  })
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(
    () => new Set(saved?.expanded),
  )
  const revealed = useRef(saved?.active)
  useEffect(() => {
    try {
      localStorage.setItem(
        key,
        JSON.stringify({ expanded: [...expanded], active: activeId }),
      )
    } catch {
      // Keep the in-memory tree usable when storage is blocked or full.
    }
  }, [key, expanded, activeId])
  return { expanded, setExpanded, revealed }
}
