import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useRouter } from "@tanstack/react-router"
import { useEffect, useId, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { directoryRowProps } from "@/components/placement/NoteBranches"
import { unassigned } from "@/components/placement/outline"
import {
  type DirectoryCreation,
  usePlacement,
} from "@/components/placement/PlacementProvider"
import { getApiErrorCode, getApiErrorMessage } from "@/utils"
import { DirectoryIcon } from "./DirectoryIcon"
import { type DirectoryEditorTarget, saveDirectory } from "./directoryApi"

function saveTarget(target: DirectoryCreation): DirectoryEditorTarget {
  if (target.kind !== "rename") return target
  const { current } = target
  return "space_id" in current
    ? { kind: "category", spaceId: current.space_id, current }
    : { kind: "space", current }
}

export function DirectoryEditor({
  target,
  onClose,
  depth = 0,
}: {
  target: DirectoryCreation
  onClose: (restoreFocus: boolean) => void
  depth?: number
}) {
  const { t } = useTranslation()
  const { ownerId } = usePlacement()
  const cache = useQueryClient()
  const router = useRouter()
  const label = t(
    target.kind === "rename"
      ? "spaces.rename"
      : target.kind === "space"
        ? "spaces.newSpace"
        : "spaces.newCategory",
  )
  const current = target.kind === "rename" ? target.current : undefined
  const [name, setName] = useState(current?.name ?? label)
  const [requestId] = useState(() => crypto.randomUUID())
  const input = useRef<HTMLInputElement>(null)
  const errorId = useId()
  const submitting = useRef(false)
  const save = useMutation({
    mutationFn: async () =>
      (
        await saveDirectory(saveTarget(target), {
          name: name.trim(),
          icon: current?.icon ?? null,
          request_id: requestId,
        })
      ).data,
    onSuccess: async (result) => {
      await cache.invalidateQueries({ queryKey: ["directory", ownerId] })
      if (target.kind === "space" && target.href === router.state.location.href)
        target.choose?.({ ...unassigned, space_id: result.id })
    },
    onError: (error) => {
      submitting.current = false
      if (!input.current) toast.error(message(error))
    },
  })
  function message(error: unknown) {
    return getApiErrorCode(error) === "name_conflict"
      ? t("spaces.duplicateName")
      : getApiErrorMessage(error, t("spaces.saveFailed"))
  }
  function finish(restore: boolean) {
    if (submitting.current) return
    if (!name.trim() || current?.name === name.trim()) return onClose(restore)
    submitting.current = true
    save.mutate(undefined, { onSuccess: () => onClose(restore) })
  }
  useEffect(() => {
    if (save.isPending) return
    const frame = requestAnimationFrame(() => {
      input.current?.focus()
      input.current?.select()
      input.current?.scrollIntoView({ block: "nearest" })
    })
    return () => cancelAnimationFrame(frame)
  }, [save.isPending])
  useEffect(() => {
    // Handle Escape before the mobile drawer's document-level dismissal.
    function cancel(event: KeyboardEvent) {
      if (
        event.target !== input.current ||
        event.key !== "Escape" ||
        event.isComposing
      )
        return
      event.preventDefault()
      event.stopPropagation()
      if (!submitting.current) {
        submitting.current = true
        onClose(true)
      }
    }
    window.addEventListener("keydown", cancel, true)
    return () => window.removeEventListener("keydown", cancel, true)
  }, [onClose])
  return (
    <form
      data-create-directory={target.kind}
      aria-label={label}
      style={directoryRowProps(depth).style}
      onSubmit={(event) => {
        event.preventDefault()
        finish(true)
      }}
    >
      <div className="flex h-10 items-center gap-1.5 ps-9 pe-1 md:h-8 md:pointer-fine:ps-7">
        <DirectoryIcon icon={current?.icon ?? null} ownerId={ownerId} />
        <input
          ref={input}
          aria-label={t("spaces.name")}
          className="tree-name"
          value={name}
          placeholder={label}
          autoComplete="off"
          aria-invalid={save.isError}
          aria-describedby={save.isError ? errorId : undefined}
          readOnly={save.isPending}
          onChange={(event) => {
            setName(event.target.value)
            if (save.isError) save.reset()
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && event.nativeEvent.isComposing)
              event.preventDefault()
          }}
          onBlur={() => {
            if (!save.isError) finish(false)
          }}
        />
      </div>
      {save.isError && (
        <p
          id={errorId}
          role="alert"
          className="px-2 py-1 text-xs text-destructive"
        >
          {message(save.error)}
        </p>
      )}
    </form>
  )
}
