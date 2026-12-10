import {
  AttachmentsService,
  type CategoryDetail,
  OrganizationService,
  type SpaceDetail,
} from "@/client"

export type DirectoryIcon = SpaceDetail["icon"]

export type DirectoryEditorTarget =
  | { kind: "space"; current?: SpaceDetail }
  | {
      kind: "category"
      spaceId: string
      parentId?: string
      current?: CategoryDetail
    }

type DirectoryPage<T> = { items: T[]; next_cursor: string | null }

async function readPages<T>(
  page: (cursor?: string) => Promise<DirectoryPage<T>>,
): Promise<T[]> {
  const items: T[] = []
  let cursor: string | undefined
  do {
    const result = await page(cursor)
    items.push(...result.items)
    cursor = result.next_cursor ?? undefined
  } while (cursor)
  return items
}

export function listSpaces(signal: AbortSignal) {
  return readPages(async (cursor) => {
    const { data } = await OrganizationService.spacesList({
      query: { cursor, limit: 100 },
      signal,
    })
    return data
  })
}

export function listCategories(spaceId: string, signal: AbortSignal) {
  return readPages(async (cursor) => {
    const { data } = await OrganizationService.categoriesList({
      path: { space_id: spaceId },
      query: { cursor, limit: 100 },
      signal,
    })
    return data
  })
}

export const directoryKeys = {
  spaces: (ownerId: string) => ["directory", ownerId, "spaces"],
  spaceDetail: (ownerId: string, spaceId: string) => [
    "directory",
    ownerId,
    "space-detail",
    spaceId,
  ],
  categories: (ownerId: string, spaceId: string) => [
    "directory",
    ownerId,
    "categories",
    spaceId,
  ],
}

export async function saveDirectory(
  target: DirectoryEditorTarget,
  body: { name: string; icon: DirectoryIcon; request_id: string },
) {
  if (target.kind === "space") {
    if (!target.current) return OrganizationService.spacesCreate({ body })
    return OrganizationService.spacesUpdate({
      path: { space_id: target.current.id },
      body: {
        name: body.name,
        icon: body.icon,
        expected_updated_at: target.current.updated_at,
      },
    })
  }
  if (!target.current) {
    return OrganizationService.categoriesCreate({
      path: { space_id: target.spaceId },
      body: { ...body, parent_id: target.parentId ?? null },
    })
  }
  return OrganizationService.categoriesUpdate({
    path: { category_id: target.current.id },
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
