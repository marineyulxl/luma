import type { Editor } from "@tiptap/react"
import { Table2 } from "lucide-react"
import { useTranslation } from "react-i18next"
import { noteTableOptions } from "@/components/NoteSlashMenu"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

export function NoteTableMenu({
  editor,
  inTable,
}: {
  editor: Editor
  inTable: boolean
}) {
  const { t } = useTranslation()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-8"
          aria-label={t("note.table.label")}
          aria-pressed={inTable}
          title={t("note.table.label")}
        >
          <Table2 aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        onCloseAutoFocus={(event) => event.preventDefault()}
      >
        <DropdownMenuItem
          disabled={inTable}
          onSelect={() =>
            editor.chain().focus().insertTable(noteTableOptions).run()
          }
        >
          {t("note.table.insert")}
        </DropdownMenuItem>
        {inTable && (
          <>
            <DropdownMenuSeparator />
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
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
