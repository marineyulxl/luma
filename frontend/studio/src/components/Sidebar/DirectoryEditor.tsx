import { useMutation } from "@tanstack/react-query"
import { isAxiosError } from "axios"
import { useId, useRef, useState } from "react"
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
import { DirectoryIconPopover } from "./DirectoryIconPopover"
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
  const iconLayer = useRef<HTMLDivElement>(null)
  const [name, setName] = useState(target.current?.name ?? "")
  const [icon, setIcon] = useState<DirectoryIconValue>(
    target.current?.icon ?? null,
  )
  const [file, setFile] = useState<{ data: File; requestId: string }>()
  const [requestId] = useState(() => crypto.randomUUID())
  const save = useMutation({
    mutationFn: async () => {
      const selected = file ? await uploadIcon(file.data, file.requestId) : icon
      await saveDirectory(target, {
        name: name.trim(),
        icon: selected,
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
    save.reset()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !save.isPending && onClose()}>
      <DialogContent
        showCloseButton={false}
        className="max-h-[calc(100dvh-2rem)] sm:max-w-sm"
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
            if (name.trim() && !save.isPending) save.mutate()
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
              <span className="text-sm font-medium">{t("spaces.icon")}</span>
              <DirectoryIconPopover
                portalContainer={iconLayer}
                icon={icon}
                file={file?.data}
                ownerId={ownerId}
                onSelect={chooseIcon}
                onFile={(data) => {
                  setFile({ data, requestId: crypto.randomUUID() })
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
          {save.isError && (
            <p role="alert" className="text-sm text-destructive">
              {errorMessage}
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
            <Button type="submit" disabled={save.isPending || !name.trim()}>
              {t(save.isPending ? "spaces.saving" : "spaces.save")}
            </Button>
          </DialogFooter>
        </form>
        <div ref={iconLayer} className="contents" />
      </DialogContent>
    </Dialog>
  )
}
