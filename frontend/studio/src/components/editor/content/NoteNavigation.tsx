import * as Popover from "@radix-ui/react-popover"
import type { Editor } from "@tiptap/react"
import { ListTree } from "lucide-react"
import {
  memo,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"
import { createPortal } from "react-dom"
import { useTranslation } from "react-i18next"
import { Button } from "@/components/ui/button"
import { useIsMobile } from "@/hooks/useMobile"
import { useNoteHeadings } from "./useNoteHeadings"

type Outline = ReturnType<typeof useNoteHeadings>

function revealCurrent(button: HTMLButtonElement | null) {
  if (!button) return
  const frame = requestAnimationFrame(() =>
    button.scrollIntoView({ block: "nearest" }),
  )
  return () => cancelAnimationFrame(frame)
}

function readingArea(editor: Editor) {
  const paper = editor.view.dom.closest(".note-editor")
  const stage = paper?.closest(".studio-stage")
  const header = stage?.parentElement?.querySelector(".studio-header")
  if (!paper || !stage || !header) return
  return { paper, stage, header }
}

function scrollContainer(stage: Element) {
  return getComputedStyle(stage).overflowY === "auto"
    ? stage
    : document.documentElement
}

// Only measure the headings needed to find the last one above the reading line.
function headingAt(editor: Editor, positions: number[], line: number) {
  let start = 0
  let end = positions.length
  while (start < end) {
    const middle = Math.floor((start + end) / 2)
    const element = editor.view.nodeDOM(positions[middle])
    if (
      element instanceof HTMLElement &&
      element.getBoundingClientRect().top <= line
    ) {
      start = middle + 1
    } else {
      end = middle
    }
  }
  return Math.max(0, start - 1)
}

export const NoteNavigation = memo(function NoteNavigation({
  editor,
}: {
  editor: Editor
}) {
  const outline = useNoteHeadings(editor, true)
  if (outline.headings.length < 2) return null
  return <OutlineMenu editor={editor} {...outline} />
})

function useReadingPosition(
  editor: Editor,
  read: Outline["read"],
  count: number,
) {
  const [active, setActive] = useState(0)
  const jump = useRef<number | null>(null)

  useEffect(() => {
    const area = readingArea(editor)
    if (!area) return
    const { paper, stage, header } = area
    jump.current = null
    let frame = 0
    function update() {
      frame = 0
      if (editor.isDestroyed) return
      const scroller = scrollContainer(stage)
      if (scroller.scrollTop === jump.current) return
      jump.current = null
      const atEnd =
        scroller.scrollTop > 0 &&
        scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1
      setActive(
        atEnd
          ? count - 1
          : headingAt(
              editor,
              read().positions,
              header.getBoundingClientRect().bottom + 36,
            ),
      )
    }
    function schedule() {
      frame ||= requestAnimationFrame(update)
    }
    const observer = new ResizeObserver(schedule)
    observer.observe(paper)
    observer.observe(header)
    stage.addEventListener("scroll", schedule)
    window.addEventListener("scroll", schedule)
    window.addEventListener("resize", schedule)
    schedule()
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      stage.removeEventListener("scroll", schedule)
      window.removeEventListener("scroll", schedule)
      window.removeEventListener("resize", schedule)
    }
  }, [editor, read, count])

  function goTo(index: number) {
    const pos = read().positions[index]
    if (pos === undefined) return
    const target = editor.view.nodeDOM(pos)
    const area = readingArea(editor)
    if (!(target instanceof HTMLElement) || !area) return
    editor.commands.setTextSelection(pos + 1)
    const scroller = scrollContainer(area.stage)
    scroller.scrollBy({
      top:
        target.getBoundingClientRect().top -
        area.header.getBoundingClientRect().bottom -
        20,
    })
    // Several headings near the end may share the same clamped scroll offset.
    jump.current = scroller.scrollTop
    setActive(index)
  }
  return { active, goTo }
}

function useOutlinePreview() {
  const [mode, setMode] = useState<"mouse" | "activate" | null>(null)
  const triggerButton = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const stop = useRef<(() => void) | null>(null)

  useLayoutEffect(() => () => stop.current?.(), [])

  function close() {
    stop.current?.()
    setMode(null)
  }

  function activate() {
    stop.current?.()
    setMode("activate")
  }

  function preview() {
    if (stop.current) return
    // Start tracking before rendering. A fast pass over the trigger can
    // already be over by the time React commits a long list.
    const controller = new AbortController()
    const options = { capture: true, signal: controller.signal }
    let timer: number | undefined
    function track(event: PointerEvent) {
      if (event.pointerType !== "mouse") return
      const target =
        event.type === "pointerout" ? event.relatedTarget : event.target
      // Trigger and content are in separate portals. Observe the destination
      // as well as pointerout so a lost leave event can't pin the preview.
      if (
        target instanceof Node &&
        (triggerButton.current?.contains(target) ||
          panel.current?.contains(target))
      ) {
        window.clearTimeout(timer)
        timer = undefined
      } else {
        timer ??= window.setTimeout(close, 120)
      }
    }
    window.addEventListener("pointerover", track, options)
    window.addEventListener("pointermove", track, options)
    window.addEventListener("pointerout", track, options)
    window.addEventListener("blur", close, { signal: controller.signal })
    stop.current = () => {
      window.clearTimeout(timer)
      controller.abort()
      stop.current = null
    }
    setMode("mouse")
  }

  function hover(event: ReactPointerEvent) {
    if (event.pointerType === "mouse") preview()
  }

  return { mode, triggerButton, panel, hover, preview, close, activate }
}

function OutlineMenu({ editor, headings, read }: { editor: Editor } & Outline) {
  const { t } = useTranslation()
  const mobile = useIsMobile()
  const label = t("note.blocks.pageOutline")
  const { active, goTo } = useReadingPosition(editor, read, headings.length)
  const { mode, triggerButton, panel, hover, preview, close, activate } =
    useOutlinePreview()
  const nav = useRef<HTMLElement>(null)
  const base = Math.min(...headings.map((heading) => heading.level))
  const start = Math.max(0, Math.min(active - 12, headings.length - 25))

  const trigger = (
    <Popover.Trigger
      asChild
      ref={triggerButton}
      onPointerOverCapture={hover}
      onPointerMoveCapture={hover}
      onClick={(event) => {
        // A mouse click must never switch the preview to a persistent popover.
        if (
          event.nativeEvent instanceof PointerEvent
            ? event.nativeEvent.pointerType === "mouse"
            : mode === "mouse" && event.detail > 0
        ) {
          event.preventDefault()
          preview()
        }
      }}
    >
      {mobile ? (
        <Button type="button" variant="ghost" size="icon-sm" aria-label={label}>
          <ListTree />
        </Button>
      ) : (
        <button type="button" className="note-outline-rail" aria-label={label}>
          {headings.slice(start, start + 25).map(({ level }, index) => (
            <span
              key={index}
              style={{ width: Math.max(6, 18 - (level - base) * 4) }}
              data-active={index + start === active}
            />
          ))}
        </button>
      )}
    </Popover.Trigger>
  )

  return (
    <Popover.Root
      open={!!mode}
      onOpenChange={(open) => (open ? activate() : close())}
    >
      {mobile ? trigger : createPortal(trigger, document.body)}
      <Popover.Portal>
        <Popover.Content
          ref={panel}
          aria-label={label}
          className="note-outline-popup"
          side={mobile ? "bottom" : "left"}
          align={mobile ? "end" : "start"}
          sideOffset={0}
          collisionPadding={12}
          onPointerMoveCapture={hover}
          onEscapeKeyDown={() => {
            if (nav.current?.contains(document.activeElement))
              triggerButton.current?.focus()
          }}
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            if (mode === "activate")
              nav.current
                ?.querySelector<HTMLButtonElement>("[aria-current]")
                ?.focus({ preventScroll: true })
          }}
          onCloseAutoFocus={(event) => event.preventDefault()}
        >
          <nav ref={nav} aria-label={label}>
            {mode &&
              headings.map(({ index, level, text }) => (
                <button
                  type="button"
                  key={index}
                  ref={index === active ? revealCurrent : undefined}
                  style={{ paddingInlineStart: 12 + (level - base) * 13 }}
                  aria-current={active === index ? "location" : undefined}
                  onClick={() => {
                    goTo(index)
                    close()
                  }}
                >
                  {text}
                </button>
              ))}
          </nav>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
