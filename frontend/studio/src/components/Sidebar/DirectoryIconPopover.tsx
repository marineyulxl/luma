import * as Popover from "@radix-ui/react-popover"
import { lazy, type RefObject, Suspense, useId, useState } from "react"
import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { builtinIcons, DirectoryIcon } from "./DirectoryIcon"
import type { DirectoryIcon as DirectoryIconValue } from "./directoryApi"

const DirectoryEmojiPicker = lazy(() => import("./DirectoryEmojiPicker"))
const tabClassName =
  "h-9 flex-none rounded-none border-0 border-b-2 border-transparent px-2 text-xs font-normal text-muted-foreground data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:font-medium data-[state=active]:text-foreground data-[state=active]:shadow-none dark:data-[state=active]:border-b-primary dark:data-[state=active]:bg-transparent"

export function DirectoryIconPopover({
  portalContainer,
  icon,
  file,
  ownerId,
  onSelect,
  onFile,
}: {
  portalContainer: RefObject<HTMLDivElement | null>
  icon: DirectoryIconValue
  file?: File
  ownerId: string
  onSelect: (icon: DirectoryIconValue) => void
  onFile: (file: File) => void
}) {
  const { t } = useTranslation()
  const fileId = useId()
  const [open, setOpen] = useState(false)
  const [fileError, setFileError] = useState(false)
  const select = (value: DirectoryIconValue) => {
    onSelect(value)
    setOpen(false)
  }

  return (
    <Popover.Root
      open={open}
      onOpenChange={(value) => {
        if (value) setFileError(false)
        setOpen(value)
      }}
    >
      <Popover.Trigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-lg"
          className="size-11 rounded-xl bg-(--studio-selection) text-(--studio-blue) hover:bg-(--studio-hover) hover:text-(--studio-blue) md:size-12"
          aria-label={t("folders.chooseIcon")}
          title={t("folders.chooseIcon")}
        >
          <DirectoryIcon
            icon={icon}
            ownerId={ownerId}
            file={file}
            className="size-6 text-2xl leading-none [&>svg]:size-full!"
          />
        </Button>
      </Popover.Trigger>
      <Popover.Portal container={portalContainer.current}>
        <Popover.Content
          aria-label={t("folders.chooseIcon")}
          side="bottom"
          align="start"
          sideOffset={6}
          collisionPadding={12}
          className="z-[60] max-h-(--radix-popover-content-available-height) w-[min(24rem,calc(100vw-1.5rem))] overflow-y-auto rounded-xl border border-border/70 bg-popover text-popover-foreground shadow-lg"
        >
          <Tabs
            className="gap-0"
            defaultValue={
              file || icon?.kind === "image"
                ? "upload"
                : icon?.kind === "builtin"
                  ? "builtin"
                  : "emoji"
            }
          >
            <div className="flex items-center justify-between gap-1 border-b border-border/60 px-2">
              <TabsList
                aria-label={t("folders.icon")}
                className="h-9 gap-1 rounded-none bg-transparent p-0"
              >
                <TabsTrigger value="emoji" className={tabClassName}>
                  {t("folders.emoji")}
                </TabsTrigger>
                <TabsTrigger value="builtin" className={tabClassName}>
                  {t("folders.builtinIcons")}
                </TabsTrigger>
                <TabsTrigger value="upload" className={tabClassName}>
                  {t("folders.uploadTab")}
                </TabsTrigger>
              </TabsList>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 px-2 text-xs font-normal text-muted-foreground"
                disabled={!icon && !file}
                onClick={() => select(null)}
              >
                {t("folders.defaultIcon")}
              </Button>
            </div>
            <TabsContent value="emoji">
              <Suspense
                fallback={
                  <p
                    role="status"
                    className="p-3 text-sm text-muted-foreground"
                  >
                    {t("folders.loading")}
                  </p>
                }
              >
                <DirectoryEmojiPicker
                  onSelect={(value) => select({ kind: "emoji", value })}
                />
              </Suspense>
            </TabsContent>
            <TabsContent
              value="builtin"
              className="flex flex-wrap gap-1.5 p-3 data-[state=inactive]:hidden"
            >
              {builtinIcons.map(([value, Glyph]) => {
                const selected =
                  !file && icon?.kind === "builtin" && icon.value === value
                return (
                  <Button
                    key={value}
                    type="button"
                    size="icon-sm"
                    variant={selected ? "secondary" : "outline"}
                    aria-label={t(`folders.icons.${value}`)}
                    title={t(`folders.icons.${value}`)}
                    aria-pressed={selected}
                    onClick={() => select({ kind: "builtin", value })}
                  >
                    <Glyph />
                  </Button>
                )
              })}
            </TabsContent>
            <TabsContent
              value="upload"
              className="grid gap-2 p-3 data-[state=inactive]:hidden"
            >
              <Label htmlFor={fileId}>{t("folders.uploadImage")}</Label>
              <Input
                id={fileId}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(event) => {
                  const picked = event.target.files?.[0]
                  event.target.value = ""
                  if (!picked) return
                  if (picked.size > 5 * 1024 * 1024) {
                    setFileError(true)
                    return
                  }
                  onFile(picked)
                  setOpen(false)
                }}
              />
              {fileError && (
                <p role="alert" className="text-sm text-destructive">
                  {t("folders.invalidImage")}
                </p>
              )}
            </TabsContent>
          </Tabs>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
