import { useQuery } from "@tanstack/react-query"
import { BookOpen, Briefcase, Folder, Layers, Sparkles } from "lucide-react"
import { useEffect, useState } from "react"

import { AttachmentsService } from "@/client"
import { cn } from "@/lib/utils"
import type { DirectoryIcon as DirectoryIconValue } from "./directoryApi"

export const builtinIcons = [
  ["folder", Folder],
  ["book-open", BookOpen],
  ["briefcase", Briefcase],
  ["layers", Layers],
  ["sparkles", Sparkles],
] as const

function BlobIcon({ blob }: { blob: Blob }) {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    const source = URL.createObjectURL(blob)
    setUrl(source)
    return () => URL.revokeObjectURL(source)
  }, [blob])

  return url ? (
    <img src={url} alt="" className="size-full rounded-[3px] object-cover" />
  ) : null
}

function AttachmentIcon({ id, ownerId }: { id: string; ownerId: string }) {
  const image = useQuery({
    queryKey: ["directory", ownerId, "icon", id],
    queryFn: async ({ signal }) => {
      const { data } = await AttachmentsService.attachmentsDownload({
        path: { attachment_id: id },
        signal,
      })
      return data
    },
    staleTime: Infinity,
    retry: false,
  })
  return image.data ? <BlobIcon blob={image.data} /> : <Folder />
}

export function DirectoryIcon({
  icon,
  ownerId,
  file,
  className,
}: {
  icon: DirectoryIconValue
  ownerId: string
  file?: File
  className?: string
}) {
  const Glyph =
    icon?.kind === "builtin"
      ? (builtinIcons.find(([value]) => value === icon.value)?.[1] ?? Folder)
      : Folder

  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid size-4 shrink-0 place-items-center [&>svg]:size-full",
        className,
      )}
    >
      {file ? (
        <BlobIcon blob={file} />
      ) : icon?.kind === "image" ? (
        <AttachmentIcon id={icon.attachment_id} ownerId={ownerId} />
      ) : icon?.kind === "emoji" ? (
        icon.value
      ) : (
        <Glyph />
      )}
    </span>
  )
}
