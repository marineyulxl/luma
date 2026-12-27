import {
  AttachmentsService,
  type FolderDetail,
  OrganizationService,
} from "@/client"

export type DirectoryIcon = FolderDetail["icon"]

export type DirectoryEditorTarget = {
  parentId?: string
  current?: FolderDetail
}

export async function listFolders(signal: AbortSignal) {
  const items: FolderDetail[] = []
  let cursor: string | undefined
  do {
    const { data } = await OrganizationService.foldersList({
      query: { cursor, limit: 100 },
      signal,
    })
    items.push(...data.items)
    cursor = data.next_cursor ?? undefined
  } while (cursor)
  return items
}

export const foldersKey = (ownerId: string) =>
  ["directory", ownerId, "folders"] as const

export async function saveDirectory(
  target: DirectoryEditorTarget,
  body: { name: string; icon: DirectoryIcon; request_id: string },
) {
  if (!target.current) {
    return OrganizationService.foldersCreate({
      body: { ...body, parent_id: target.parentId ?? null },
    })
  }
  return OrganizationService.foldersUpdate({
    path: { folder_id: target.current.id },
    body: {
      name: body.name,
      icon: body.icon,
      expected_updated_at: target.current.updated_at,
    },
  })
}

export async function uploadIcon(file: File, requestId: string) {
  const { data } = await AttachmentsService.attachmentsUpload({
    body: { file, request_id: requestId },
  })
  return { kind: "image", attachment_id: data.id } as const
}
