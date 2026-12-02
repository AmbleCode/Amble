import { useMemo } from "react";
import { isWeb } from "@/constants/platform";
import { readerKeyAction, type ReaderKeyAction } from "./keys";

interface WebKeyEvent {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  target: unknown;
  preventDefault(): void;
  stopPropagation(): void;
}

function isEditableTarget(target: unknown): boolean {
  const element = target as { closest?: (selector: string) => unknown } | null;
  return Boolean(element?.closest?.("input, textarea, select, [contenteditable=true], .cm-editor"));
}

/**
 * Props to spread on one reader's root View. Returns an empty object off the web, and
 * never listens on `window`. `onAction` returns true when the reader used the key; only
 * then is the browser default prevented.
 */
export function useReaderKeyProps(onAction: (action: ReaderKeyAction) => boolean): object {
  return useMemo(() => {
    if (!isWeb) return {};
    return {
      onKeyDown: (event: WebKeyEvent) => {
        const action = readerKeyAction({
          key: event.key,
          ctrlKey: event.ctrlKey,
          metaKey: event.metaKey,
          altKey: event.altKey,
          shiftKey: event.shiftKey,
          editable: isEditableTarget(event.target),
        });
        if (action && onAction(action)) {
          event.preventDefault();
          event.stopPropagation();
        }
      },
    };
  }, [onAction]);
}
