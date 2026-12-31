import * as ContextMenu from "@radix-ui/react-context-menu"
import { useNavigate } from "@tanstack/react-router"
import {
  Download,
  Ellipsis,
  FolderInput,
  History,
  Pencil,
  Trash2,
} from "lucide-react"
import { type ReactElement, useRef } from "react"
import { useTranslation } from "react-i18next"
import type { NoteNode } from "@/client"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useSidebar } from "@/components/ui/sidebar"
import { noteLink } from "@/lib/noteNavigation"
import { usePlacement } from "./PlacementProvider"

export const menuStyle =
  "z-50 min-w-32 overflow-y-auto rounded-lg border bg-popover p-1 text-popover-foreground shadow-sm"
export const itemStyle =
  "flex min-h-10 md:pointer-fine:min-h-8 cursor-default select-none items-center gap-2 rounded-sm px-2 py-1 text-sm outline-hidden focus:bg-accent focus:text-accent-foreground [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground"

type NoteActions = { history: () => void; exportMarkdown: () => void }

export function TreeMenu({
  actions,
  children,
  buttonClass,
  name,
  onRename,
  onMove,
  onDelete,
}: {
  actions?: NoteActions
  children?: ReactElement
  buttonClass?: string
  name: string
  onRename?: () => void
  onDelete?: () => void
  onMove?: () => void
}) {
  const { t } = useTranslation()
  // Release the menu's pointer lock before opening another dialog or closing the drawer.
  const afterClose = useRef<(() => void) | null>(null)
  const onCloseAutoFocus = (event: Event) => {
    const action = afterClose.current
    if (!action) return
    event.preventDefault()
    afterClose.current = null
    action()
  }
  const Item = children ? ContextMenu.Item : DropdownMenuItem
  const Separator = children ? ContextMenu.Separator : DropdownMenuSeparator
  const items = (
    <>
      {onRename && (
        <Item
          className={itemStyle}
          onSelect={() => {
            afterClose.current = onRename
          }}
        >
          <Pencil />
          {t("folders.rename")}
        </Item>
      )}
      {onMove && (
        <Item
          className={itemStyle}
          onSelect={() => {
            afterClose.current = onMove
          }}
        >
          <FolderInput />
          {t("placement.move")}
        </Item>
      )}
      {actions && (
        <>
          <Item
            className={itemStyle}
            onSelect={() => {
              afterClose.current = actions.history
            }}
          >
            <History />
            {t("library.history")}
          </Item>
          <Item
            className={itemStyle}
            onSelect={() => {
              afterClose.current = actions.exportMarkdown
            }}
          >
            <Download />
            {t("library.export")}
          </Item>
        </>
      )}
      {onDelete && (
        <>
          <Separator className="my-1 h-px bg-border" />
          <Item
            className={
              itemStyle +
              " text-destructive focus:text-destructive [&_svg]:text-destructive"
            }
            onSelect={() => {
              afterClose.current = onDelete
            }}
          >
            <Trash2 />
            {t("trash.delete")}
          </Item>
        </>
      )}
    </>
  )
  const label = t("folders.menu", { name })
  if (!children)
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            size="icon-sm"
            variant="ghost"
            className={buttonClass}
            aria-label={label}
            title={label}
          >
            <Ellipsis />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          className={menuStyle}
          align="end"
          onCloseAutoFocus={onCloseAutoFocus}
        >
          {items}
        </DropdownMenuContent>
      </DropdownMenu>
    )
  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger asChild>{children}</ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Content
          className={menuStyle}
          collisionPadding={8}
          aria-label={label}
          onCloseAutoFocus={onCloseAutoFocus}
        >
          {items}
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  )
}

export function NoteMenu({
  actions,
  note,
  children,
  buttonClass,
  disabled = false,
  onRename,
}: {
  actions?: NoteActions
  note: NoteNode
  children?: ReactElement
  buttonClass?: string
  disabled?: boolean
  onRename?: () => void
}) {
  const { t } = useTranslation()
  const { setTarget, setRenameId, activeId, setRemoval } = usePlacement()
  const { isMobile, setOpenMobile } = useSidebar()
  const navigate = useNavigate()
  if (disabled) return children
  return (
    <TreeMenu
      actions={actions}
      buttonClass={buttonClass}
      name={note.title || t("note.untitled")}
      onMove={() => setTarget(note)}
      onDelete={() => setRemoval({ kind: "note", item: note })}
      onRename={
        onRename ??
        (async () => {
          if (isMobile) setOpenMobile(false)
          if (activeId !== note.id) await navigate(noteLink(note.id))
          setRenameId(note.id)
        })
      }
    >
      {children}
    </TreeMenu>
  )
}
