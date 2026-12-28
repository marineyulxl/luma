import { Marked, type marked } from "marked"

// Tiptap registers tokenizer closures with marked.use(). Sharing the default
// registry would keep every previous editor and its document reachable.
export function createMarkdownOptions() {
  return {
    // Tiptap 3.35 types this as the callable singleton but uses the instance API.
    marked: new Marked() as unknown as typeof marked,
    markedOptions: { gfm: true },
  }
}
