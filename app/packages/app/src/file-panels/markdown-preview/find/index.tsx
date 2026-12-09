import type { ReactElement } from "react";

/** Native has no DOM text ranges to highlight, so the preview shows without Find. */
export function MarkdownPreviewFind({ children }: { children: ReactElement }) {
  return children;
}
