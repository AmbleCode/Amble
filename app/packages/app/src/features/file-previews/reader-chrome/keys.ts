/**
 * Maps a key press to a reader intent. It attaches nothing: a reader passes events from
 * its own focused root, so editors, inputs and the chat composer never reach it.
 * Which intents a reader honors is its own choice.
 */
export type ReaderKeyAction =
  | "find"
  | "close"
  | "previous-unit"
  | "next-unit"
  | "first-unit"
  | "last-unit"
  | "previous-page"
  | "next-page";

export interface ReaderKeyEventLike {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  /** The event target is an input, the source editor or another text-entry surface. */
  editable?: boolean;
}

export function readerKeyAction(event: ReaderKeyEventLike): ReaderKeyAction | null {
  const modified = Boolean(event.ctrlKey || event.metaKey);
  if (modified && !event.altKey && event.key.toLowerCase() === "f") return "find";
  if (event.editable) return event.key === "Escape" ? "close" : null;
  if (modified || event.altKey) return null;
  switch (event.key) {
    case "Escape":
      return "close";
    case "[":
    case "ArrowLeft":
      return "previous-unit";
    case "]":
    case "ArrowRight":
      return "next-unit";
    case "Home":
      return "first-unit";
    case "End":
      return "last-unit";
    case "PageUp":
      return "previous-page";
    case "PageDown":
      return "next-page";
    default:
      return null;
  }
}
