import { createContext, type ReactNode, useContext } from "react"
import { createPortal } from "react-dom"

export const EditorHeaderContext = createContext<{
  leading: HTMLDivElement | null
  trailing: HTMLDivElement | null
} | null>(null)

export function EditorHeaderSlot({
  side,
  children,
}: {
  side: "leading" | "trailing"
  children: ReactNode
}) {
  const target = useContext(EditorHeaderContext)?.[side]
  return target ? createPortal(children, target) : null
}
