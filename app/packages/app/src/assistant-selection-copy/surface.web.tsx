// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { createAssistantSelectionClipboardContent } from "./content.web";

interface AssistantSelectionCopySurfaceProps {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}

const DISPLAY_CONTENTS: CSSProperties = { display: "contents" };

export function AssistantSelectionCopySurface({
  children,
  style,
}: AssistantSelectionCopySurfaceProps) {
  const surfaceRef = useRef<HTMLDivElement>(null);

  // Chromium aims a copy event at the visible selection, not the DOM range. A
  // selection of only an SVG formula has none, so the event lands on the preceding
  // text or on the body. Listen on the document and go by where the range is.
  useEffect(() => {
    const onCopy = (event: ClipboardEvent) => {
      const surface = surfaceRef.current;
      const selection = window.getSelection();
      if (
        event.defaultPrevented ||
        !event.clipboardData ||
        !surface ||
        !selection?.rangeCount ||
        !surface.contains(selection.getRangeAt(0).commonAncestorContainer) ||
        (event.target instanceof Element &&
          event.target.closest("input, textarea, [contenteditable]"))
      ) {
        return;
      }
      const content = createAssistantSelectionClipboardContent(selection);
      if (!content) return;
      event.preventDefault();
      event.clipboardData.setData("text/plain", content.plainText);
      event.clipboardData.setData("text/html", content.html);
    };
    document.addEventListener("copy", onCopy);
    return () => document.removeEventListener("copy", onCopy);
  }, []);

  useEffect(() => {
    const surface = surfaceRef.current;
    if (!surface) return;

    // The app's surrounding swipe GestureDetectors capture mouse pointers even
    // while their gestures are disabled. Captured moves stay targeted at the first
    // text span, so the browser cannot extend a selection into another row.
    // Shield only a primary-button drag begun in non-interactive assistant text.
    let selectingPointerId: number | null = null;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (
        event.pointerType !== "mouse" ||
        event.button !== 0 ||
        !(target instanceof Element) ||
        !target.closest('[data-testid="assistant-message"]') ||
        target.closest(
          'a, button, input, textarea, select, [contenteditable], [role="button"], [role="link"]',
        )
      ) {
        return;
      }
      selectingPointerId = event.pointerId;
      event.stopPropagation();
    };
    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerId !== selectingPointerId) return;
      if (event.buttons !== 1) {
        selectingPointerId = null;
        return;
      }
      event.stopPropagation();
    };
    const onPointerEnd = (event: PointerEvent) => {
      if (event.pointerId !== selectingPointerId) return;
      selectingPointerId = null;
      event.stopPropagation();
    };
    const clearPointer = (event: PointerEvent) => {
      if (event.pointerId === selectingPointerId) selectingPointerId = null;
    };
    surface.addEventListener("pointerdown", onPointerDown, { capture: true });
    surface.addEventListener("pointermove", onPointerMove, { capture: true });
    surface.addEventListener("pointerup", onPointerEnd, { capture: true });
    surface.addEventListener("pointercancel", onPointerEnd, { capture: true });
    window.addEventListener("pointerup", clearPointer);
    window.addEventListener("pointercancel", clearPointer);
    return () => {
      surface.removeEventListener("pointerdown", onPointerDown, { capture: true });
      surface.removeEventListener("pointermove", onPointerMove, { capture: true });
      surface.removeEventListener("pointerup", onPointerEnd, { capture: true });
      surface.removeEventListener("pointercancel", onPointerEnd, { capture: true });
      window.removeEventListener("pointerup", clearPointer);
      window.removeEventListener("pointercancel", clearPointer);
    };
  }, []);

  return (
    <div ref={surfaceRef} data-assistant-selection-copy-surface="true" style={DISPLAY_CONTENTS}>
      <View style={style}>{children}</View>
    </div>
  );
}
