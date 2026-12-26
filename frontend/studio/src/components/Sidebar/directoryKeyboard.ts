import { type KeyboardEvent, useEffect, useRef } from "react"

const linkSelector = ".directory-row > a"

export function useRenameFocus() {
  const returnTo = useRef<HTMLLIElement | null>(null)
  // After unmount the row contains its link again, including after async saves.
  useEffect(() => {
    return () => {
      if (document.activeElement === document.body)
        returnTo.current
          ?.querySelector<HTMLAnchorElement>(`:scope > ${linkSelector}`)
          ?.focus()
    }
  }, [])
  return returnTo
}

export function directoryKeyProps(
  rename: () => void,
  expanded: boolean,
  toggle?: () => void,
) {
  return {
    "aria-keyshortcuts": "F2",
    onKeyDown(event: KeyboardEvent<HTMLElement>) {
      if (
        event.defaultPrevented ||
        event.nativeEvent.isComposing ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey
      )
        return
      const { key, currentTarget } = event
      if (key === "F2") {
        event.preventDefault()
        if (!event.repeat) rename()
        return
      }
      if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(key))
        return
      const item = currentTarget.closest("li")
      if (!item) return
      event.preventDefault()

      // Collapsed branches are unmounted. DOM order includes both folders and notes.
      if (key === "ArrowUp" || key === "ArrowDown") {
        const group = item.closest('[data-sidebar="group"]')
        const link = item.querySelector<HTMLAnchorElement>(
          `:scope > ${linkSelector}`,
        )
        if (!group || !link) return
        const links = Array.from(
          group.querySelectorAll<HTMLAnchorElement>(linkSelector),
        )
        const index = links.indexOf(link)
        links[index + (key === "ArrowDown" ? 1 : -1)]?.focus()
        return
      }
      const right = key === "ArrowRight"
      if (toggle && expanded !== right) {
        toggle()
        return
      }
      if (right) {
        item
          .querySelector<HTMLAnchorElement>(`:scope > ul ${linkSelector}`)
          ?.focus()
      } else {
        item.parentElement
          ?.closest("li")
          ?.querySelector<HTMLAnchorElement>(`:scope > ${linkSelector}`)
          ?.focus()
      }
    },
  }
}
