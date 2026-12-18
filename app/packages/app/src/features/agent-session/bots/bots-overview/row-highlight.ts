// A row's quiet facts (next run, cost, schedule) show while the row is highlighted by a pointer or
// the keyboard. Where nothing can hover, and on the compact layout, they always show.
import { createContext, useCallback, useState } from "react";
import { useRevealsWithoutHover } from "@/hooks/hover-reveal";

export const FactsRevealed = createContext(true);

export function useRowHighlight() {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const always = useRevealsWithoutHover();
  const onHoverIn = useCallback(() => setHovered(true), []);
  const onHoverOut = useCallback(() => setHovered(false), []);
  const onFocus = useCallback(() => setFocused(true), []);
  const onBlur = useCallback(() => setFocused(false), []);
  return {
    hovered,
    focused,
    revealed: always || hovered || focused,
    onHoverIn,
    onHoverOut,
    onFocus,
    onBlur,
  };
}
