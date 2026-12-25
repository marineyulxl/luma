import type { Editor } from "@tiptap/react"
import { Table2 } from "lucide-react"
import { useTranslation } from "react-i18next"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

export function NoteTableMenu({
  editor,
  onOpenChange,
}: {
  editor: Editor
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useTranslation()
  return (
    <DropdownMenu modal={false} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-8"
          aria-label={t("note.table.label")}
          title={t("note.table.label")}
        >
          <Table2 aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        onEscapeKeyDown={() => editor.commands.focus()}
        onCloseAutoFocus={(event) => event.preventDefault()}
      >
        <DropdownMenuItem
          onSelect={() => editor.chain().focus().addRowAfter().run()}
        >
          {t("note.table.addRow")}
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => editor.chain().focus().addColumnAfter().run()}
        >
          {t("note.table.addColumn")}
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => editor.chain().focus().deleteRow().run()}
        >
          {t("note.table.deleteRow")}
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => editor.chain().focus().deleteColumn().run()}
        >
          {t("note.table.deleteColumn")}
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => editor.chain().focus().deleteTable().run()}
        >
          {t("note.table.delete")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
