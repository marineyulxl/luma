import { useMutation } from "@tanstack/react-query"
import { Check, Loader2, X } from "lucide-react"
import { useEffect, useId, useRef, useState } from "react"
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
import { getApiErrorCode, getApiErrorMessage } from "@/utils"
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
  onSaved: (id: string) => Promise<void>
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
      const result = await saveDirectory(target, {
        name: name.trim(),
        icon: selected,
        request_id: requestId,
      })
      return result.data.id
    },
    onSuccess: async (id) => {
      await onSaved(id)
      onClose()
    },
  })
  const errorCode = getApiErrorCode(save.error)
  const errorMessage =
    errorCode === "name_conflict"
      ? t("spaces.duplicateName")
      : errorCode === "timestamp_conflict"
        ? t("spaces.stale")
        : errorCode === "unsupported_media_type" ||
            errorCode === "payload_too_large"
          ? t("spaces.invalidImage")
          : getApiErrorMessage(save.error, t("spaces.saveFailed"))

  const chooseIcon = (value: DirectoryIconValue) => {
    setIcon(value)
    setFile(undefined)
    save.reset()
  }

  const iconButton = (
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
  )
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!input.current) return
    const frame = requestAnimationFrame(() => {
      input.current?.focus()
      input.current?.scrollIntoView({ block: "nearest" })
    })
    return () => cancelAnimationFrame(frame)
  }, [])
  useEffect(() => {
    if (!input.current) return
    // Handle Escape before the mobile drawer's document-level dismissal.
    function cancel(event: KeyboardEvent) {
      if (
        event.target === input.current &&
        event.key === "Escape" &&
        !event.isComposing
      ) {
        event.preventDefault()
        event.stopPropagation()
        onClose()
      }
    }
    window.addEventListener("keydown", cancel, true)
    return () => {
      window.removeEventListener("keydown", cancel, true)
    }
  }, [onClose])
  if (target.kind === "space" && !target.current) {
    return (
      <>
        <form
          aria-label={t("spaces.newSpace")}
          onSubmit={(event) => {
            event.preventDefault()
            if (name.trim() && !save.isPending) save.mutate()
          }}
        >
          <fieldset disabled={save.isPending} className="space-inline">
            {iconButton}
            <input
              ref={input}
              type="text"
              aria-label={t("spaces.name")}
              placeholder={t("spaces.spaceName")}
              autoComplete="off"
              value={name}
              onChange={(event) => {
                setName(event.target.value)
                if (save.isError) save.reset()
              }}
            />
            <button
              type="submit"
              aria-label={t("spaces.save")}
              title={t("spaces.save")}
              disabled={!name.trim()}
              className="text-[var(--studio-blue)]"
            >
              {save.isPending ? (
                <Loader2 className="animate-spin" />
              ) : (
                <Check />
              )}
            </button>
            <button
              type="button"
              aria-label={t("spaces.cancel")}
              title={t("spaces.cancel")}
              onClick={onClose}
              className="text-muted-foreground"
            >
              <X />
            </button>
          </fieldset>
          {save.isError && (
            <p role="alert" className="px-2 py-1 text-xs text-destructive">
              {errorMessage}
            </p>
          )}
        </form>
        <div ref={iconLayer} className="contents" />
      </>
    )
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
              {iconButton}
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
