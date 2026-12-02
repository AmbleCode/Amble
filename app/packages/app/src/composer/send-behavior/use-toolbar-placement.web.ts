import { useLayoutEffect, useRef, useState } from "react";
import type { View } from "react-native";
import { isWeb } from "@/constants/platform";
import { resolveSendBehaviorPlacement, type SendBehaviorPlacement } from "./layout";

export function useSendBehaviorToolbarPlacement(enabled: boolean) {
  const barRef = useRef<View>(null);
  const leftRef = useRef<View>(null);
  const rightRef = useRef<View>(null);
  const editorRef = useRef<View>(null);
  const candidateRef = useRef<View>(null);
  const menuRef = useRef<View>(null);
  const legacyRef = useRef<View>(null);
  const [placement, setPlacement] = useState<{ placement: SendBehaviorPlacement; right: number }>({
    placement: "legacy",
    right: 0,
  });
  const placementRef = useRef<SendBehaviorPlacement>("legacy");
  const restoreFocus = useRef(false);

  useLayoutEffect(() => {
    if (!isWeb || !enabled) return;
    const bar = barRef.current as unknown as HTMLElement | null;
    const left = leftRef.current as unknown as HTMLElement | null;
    const right = rightRef.current as unknown as HTMLElement | null;
    const editor = editorRef.current as unknown as HTMLElement | null;
    const candidate = candidateRef.current as unknown as HTMLElement | null;
    const menu = menuRef.current as unknown as HTMLElement | null;
    if (!bar || !left || !right || !editor || !candidate || !menu) return;
    // Bottom-bar controls are for precise pointers. A touch-capable surface retains
    // the existing selector and its platform control sizing.
    const pointer = window.matchMedia("(any-pointer: coarse)");
    let frame = 0;
    let previousMeasurement: { barWidth: number; availableWidth: number } | undefined;
    function measure() {
      frame = 0;
      if (!bar || !left || !right || !editor || !candidate || !menu) return;
      const barBounds = bar.getBoundingClientRect();
      if (barBounds.width <= 0) return; // Retained hidden panes keep their last placement.
      const rightBounds = right.getBoundingClientRect();
      const candidateBounds = candidate.getBoundingClientRect();
      // AgentControls grows to fill the left group. Its buttons, rather than that
      // flex box, identify the occupied space. No sibling changes density when the
      // absolutely positioned candidate is revealed.
      const controls = left.querySelectorAll<HTMLElement>(
        "button,[role=button],[role=combobox],input",
      );
      const occupiedRight = Array.from(controls).reduce((edge, control) => {
        const bounds = control.getBoundingClientRect();
        return bounds.width > 0 ? Math.max(edge, bounds.right) : edge;
      }, left.getBoundingClientRect().left);
      const gap = Number.parseFloat(getComputedStyle(right).columnGap) || 0;
      const availableWidth = rightBounds.left - occupiedRight - gap * 2;
      // Resize hysteresis prevents boundary flicker. A change to the controls at
      // the same row width must recover as soon as the larger presentation fits.
      const contentChanged =
        previousMeasurement?.barWidth === barBounds.width &&
        previousMeasurement.availableWidth !== availableWidth;
      previousMeasurement = { barWidth: barBounds.width, availableWidth };
      const nextPlacement = resolveSendBehaviorPlacement({
        placement: placementRef.current,
        availableWidth,
        availableHeight: barBounds.height,
        width: candidateBounds.width,
        menuWidth: menu.getBoundingClientRect().width,
        height: Math.max(candidateBounds.height, menu.getBoundingClientRect().height),
        finePointer: !pointer.matches,
        contentChanged,
      });
      const trailing = barBounds.right - rightBounds.left + gap;
      if (nextPlacement !== placementRef.current) {
        const legacy = legacyRef.current as unknown as HTMLElement | null;
        restoreFocus.current =
          candidate.contains(document.activeElement) ||
          menu.contains(document.activeElement) ||
          Boolean(menu.querySelector("[aria-expanded=true]")) ||
          Boolean(legacy?.contains(document.activeElement));
        placementRef.current = nextPlacement;
      }
      setPlacement((current) =>
        current.placement === nextPlacement && current.right === trailing
          ? current
          : { placement: nextPlacement, right: trailing },
      );
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(measure);
    }
    const sizes = new ResizeObserver(schedule);
    for (const node of [bar, left, right, editor, candidate, menu]) sizes.observe(node);
    // Labels/density/model selections can change within an unchanged flex box.
    const content = new MutationObserver(schedule);
    content.observe(left, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["style", "class"],
    });
    pointer.addEventListener("change", schedule);
    measure();
    return () => {
      sizes.disconnect();
      content.disconnect();
      pointer.removeEventListener("change", schedule);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [enabled]);

  useLayoutEffect(() => {
    if (!isWeb || !restoreFocus.current) return;
    restoreFocus.current = false;
    const refs = { inline: candidateRef, menu: menuRef, legacy: legacyRef };
    const target = refs[placement.placement].current as unknown as HTMLElement | null;
    target
      ?.querySelector<HTMLElement>("[role=radio][aria-checked=true],button,[role=button]")
      ?.focus();
  }, [placement.placement]);

  return {
    visible: enabled && placement.placement !== "legacy",
    placement: enabled ? placement.placement : "legacy",
    right: placement.right,
    barRef,
    leftRef,
    rightRef,
    editorRef,
    candidateRef,
    menuRef,
    legacyRef,
  };
}
