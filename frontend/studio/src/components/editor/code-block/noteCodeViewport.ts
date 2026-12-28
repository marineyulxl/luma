// A single observer for all blocks. Focused blocks stay live even when scrolled away.
const listeners = new WeakMap<Element, (visible: boolean) => void>()
let observer: IntersectionObserver | undefined

// A callback created alongside the cleanup closure can retain the first block's
// lexical environment (including its editor) for the lifetime of the observer.
function notifyVisibility(entries: IntersectionObserverEntry[]) {
  for (const entry of entries)
    listeners.get(entry.target)?.(entry.isIntersecting)
}

export function observeCodeBlock(
  element: HTMLElement,
  change: (visible: boolean) => void,
) {
  observer ??= new IntersectionObserver(notifyVisibility, {
    rootMargin: "320px 0px",
  })
  listeners.set(element, change)
  observer.observe(element)
  return () => {
    listeners.delete(element)
    observer?.unobserve(element)
  }
}
