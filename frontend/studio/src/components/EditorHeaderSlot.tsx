import { createContext, useContext } from "react"
import { createPortal } from "react-dom"

export const EditorHeaderContext = createContext<HTMLDivElement | null>(null)

export function EditorHeaderSlot({ children }: { children: React.ReactNode }) {
  const target = useContext(EditorHeaderContext)
  return target ? createPortal(children, target) : null
}
