import { useMutation } from "@tanstack/react-query"
import { isAxiosError } from "axios"
import { useId, useState } from "react"
import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { builtinIcons, DirectoryIcon } from "./DirectoryIcon"
import {
  type DirectoryEditorTarget,
  type DirectoryIcon as DirectoryIconValue,
  saveDirectory,
  uploadIcon,
} from "./directoryApi"

export function DirectoryEditor({
  target,
  ownerId,
  onClose,
  onSaved,
  returnFocus,
}: {
  target: DirectoryEditorTarget
  ownerId: string
  onClose: () => void
  onSaved: () => Promise<void>
  returnFocus: HTMLElement | null
}) {
  const { t } = useTranslation()
  const nameId = useId()
  const emojiId = useId()
  const fileId = useId()
  const [name, setName] = useState(target.current?.name ?? "")
  const [icon, setIcon] = useState<DirectoryIconValue>(
    target.current?.icon ?? null,
  )
  const [file, setFile] = useState<{ data: File; requestId: string }>()
  const [fileError, setFileError] = useState(false)
  const [requestId] = useState(() => crypto.randomUUID())
  const save = useMutation({
    mutationFn: async () => {
      const selected = file ? await uploadIcon(file.data, file.requestId) : icon
      await saveDirectory(target, {
        name: name.trim(),
        icon:
          selected?.kind === "emoji" && !selected.value.trim()
            ? null
            : selected,
        request_id: requestId,
      })
    },
    onSuccess: async () => {
      await onSaved()
      onClose()
    },
  })
  const errorCode = isAxiosError<{ code?: string }>(save.error)
    ? save.error.response?.data?.code
    : undefined
  const errorMessage =
    errorCode === "name_conflict"
      ? t("spaces.duplicateName")
      : errorCode === "timestamp_conflict"
        ? t("spaces.stale")
        : errorCode === "unsupported_media_type" ||
            errorCode === "payload_too_large"
          ? t("spaces.invalidImage")
          : t("spaces.saveFailed")

  const chooseIcon = (value: DirectoryIconValue) => {
    setIcon(value)
    setFile(undefined)
    setFileError(false)
    save.reset()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !save.isPending && onClose()}>
      <DialogContent
        showCloseButton={false}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-sm"
        onCloseAutoFocus={(event) => {
          if (returnFocus?.isConnected) {
            event.preventDefault()
            returnFocus.focus()
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>
            {target.kind === "space"
              ? t(target.current ? "spaces.editSpace" : "spaces.newSpace")
              : t(
                  target.current ? "spaces.editCategory" : "spaces.newCategory",
                )}
          </DialogTitle>
          <DialogDescription className="sr-only">
            {t("spaces.editorDescription")}
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            if (name.trim() && !fileError && !save.isPending) save.mutate()
          }}
        >
          <fieldset disabled={save.isPending} className="grid gap-4">
            <div className="grid gap-2">
              <Label htmlFor={nameId}>{t("spaces.name")}</Label>
              <Input
                id={nameId}
                required
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
            <div className="grid gap-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">{t("spaces.icon")}</span>
                <DirectoryIcon
                  icon={icon}
                  ownerId={ownerId}
                  file={file?.data}
                  className="size-7"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant={icon === null && !file ? "secondary" : "outline"}
                  aria-pressed={icon === null && !file}
                  onClick={() => chooseIcon(null)}
                >
                  {t("spaces.defaultIcon")}
                </Button>
                {builtinIcons.map(([value, Glyph]) => {
                  const selected =
                    !file && icon?.kind === "builtin" && icon.value === value
                  return (
                    <Button
                      key={value}
                      type="button"
                      size="icon-sm"
                      variant={selected ? "secondary" : "outline"}
                      aria-label={t(`spaces.icons.${value}`)}
                      title={t(`spaces.icons.${value}`)}
                      aria-pressed={selected}
                      onClick={() => chooseIcon({ kind: "builtin", value })}
                    >
                      <Glyph />
                    </Button>
                  )
                })}
              </div>
              <Label htmlFor={emojiId}>{t("spaces.emoji")}</Label>
              <Input
                id={emojiId}
                value={!file && icon?.kind === "emoji" ? icon.value : ""}
                placeholder="📚"
                maxLength={24}
                onChange={(event) =>
                  chooseIcon({ kind: "emoji", value: event.target.value })
                }
              />
              <Label htmlFor={fileId}>{t("spaces.uploadImage")}</Label>
              <Input
                id={fileId}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(event) => {
                  const picked = event.target.files?.[0]
                  event.target.value = ""
                  if (!picked) return
                  setFileError(picked.size > 5 * 1024 * 1024)
                  setFile(
                    picked.size > 5 * 1024 * 1024
                      ? undefined
                      : {
                          data: picked,
                          requestId: crypto.randomUUID(),
                        },
                  )
                  save.reset()
                }}
              />
              {file && (
                <span className="truncate text-xs text-muted-foreground">
                  {file.data.name}
                </span>
              )}
            </div>
          </fieldset>
          {(fileError || save.isError) && (
            <p role="alert" className="text-sm text-destructive">
              {fileError ? t("spaces.invalidImage") : errorMessage}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={save.isPending}
              onClick={onClose}
            >
              {t("spaces.cancel")}
            </Button>
            <Button
              type="submit"
              disabled={save.isPending || !name.trim() || fileError}
            >
              {t(save.isPending ? "spaces.saving" : "spaces.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
