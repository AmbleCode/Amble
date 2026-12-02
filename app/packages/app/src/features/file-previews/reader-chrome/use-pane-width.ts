import { useCallback, useState } from "react";
import type { LayoutChangeEvent } from "react-native";
import { readerLayoutTier, type ReaderLayoutTier } from "./layout";

/** Measures the reader's own pane, which can be narrower than the window in split layouts. */
export function useReaderPaneWidth(initialWidth = 0): {
  width: number;
  tier: ReaderLayoutTier;
  onLayout: (event: LayoutChangeEvent) => void;
} {
  const [width, setWidth] = useState(initialWidth);
  const onLayout = useCallback(
    (event: LayoutChangeEvent) => setWidth(Math.round(event.nativeEvent.layout.width)),
    [],
  );
  return { width, tier: readerLayoutTier(width), onLayout };
}
