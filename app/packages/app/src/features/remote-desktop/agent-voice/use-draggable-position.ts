import { useCallback, useMemo, useRef, useState } from "react";
import { PanResponder, Platform, type LayoutChangeEvent } from "react-native";

/** The pill's place lasts for the app session. */
// A phone letterboxes the picture, so the pill can sit low; a wide view keeps clear of a taskbar.
let rememberedOffset = { right: 12, bottom: Platform.OS === "web" ? 64 : 8 };

/** Dragged by its handle, kept inside the picture, so it never has to cover what is needed. */
export function useDraggablePosition() {
  const [offset, setOffset] = useState(rememberedOffset);
  const [limits, setLimits] = useState({ width: 0, height: 0 });
  const [dock, setDock] = useState({ width: 0, height: 0 });
  const clamp = useCallback(
    (next: { right: number; bottom: number }) => ({
      right: Math.max(8, Math.min(next.right, Math.max(8, limits.width - dock.width - 8))),
      bottom: Math.max(8, Math.min(next.bottom, Math.max(8, limits.height - dock.height - 8))),
    }),
    [limits, dock],
  );
  const position = limits.width > 0 ? clamp(offset) : offset;
  const positionRef = useRef(position);
  positionRef.current = position;
  const clampRef = useRef(clamp);
  clampRef.current = clamp;
  const handlers = useMemo(() => {
    let origin = positionRef.current;
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        origin = positionRef.current;
      },
      onPanResponderMove: (_event, gesture) => {
        rememberedOffset = clampRef.current({
          right: origin.right - gesture.dx,
          bottom: origin.bottom - gesture.dy,
        });
        setOffset(rememberedOffset);
      },
    }).panHandlers;
  }, []);
  const onParentLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setLimits({ width, height });
  }, []);
  const onDockLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setDock({ width, height });
  }, []);
  return { position, handlers, onParentLayout, onDockLayout };
}
