/**
 * Roving keyboard navigation for the Publish radio groups. A `role="radio"` control must move the
 * selection with the arrow keys (and Home/End), so the visual cards behave like a real radio group
 * for keyboard and assistive-technology users, not only with a pointer.
 */
export type RadioDirection = "next" | "previous" | "first" | "last";

export function radioKeyToDirection(key: string): RadioDirection | null {
  switch (key) {
    case "ArrowDown":
    case "ArrowRight":
      return "next";
    case "ArrowUp":
    case "ArrowLeft":
      return "previous";
    case "Home":
      return "first";
    case "End":
      return "last";
    default:
      return null;
  }
}

export function nextRadioIndex(current: number, count: number, direction: RadioDirection): number {
  if (count <= 0) return -1;
  const index = current < 0 || current >= count ? 0 : current;
  switch (direction) {
    case "first":
      return 0;
    case "last":
      return count - 1;
    case "next":
      return (index + 1) % count;
    case "previous":
      return (index - 1 + count) % count;
  }
}

export interface RadioKeyEvent {
  key: string;
  preventDefault?: () => void;
}

/**
 * One keydown handler for a radio group: arrow keys move the selection (wrapping), Home/End jump to
 * the ends. Non-navigation keys are ignored so Tab and Enter keep their normal behavior.
 */
export function radioKeyHandler(input: {
  keys: readonly string[];
  selectedKey: string | null;
  onSelect: (key: string) => void;
  /** Move real DOM focus to the newly selected radio so Space cannot re-select the old option. */
  focus?: (key: string) => void;
}): (event: RadioKeyEvent) => void {
  return (event) => {
    const direction = radioKeyToDirection(event.key);
    if (!direction) return;
    event.preventDefault?.();
    const current = input.selectedKey ? input.keys.indexOf(input.selectedKey) : -1;
    const index = nextRadioIndex(current, input.keys.length, direction);
    const key = index >= 0 ? input.keys[index] : undefined;
    if (key === undefined) return;
    input.onSelect(key);
    input.focus?.(key);
  };
}

/** Roving tab stop: only the selected radio is in the tab order. */
export function radioTabIndex(selectedKey: string | null, key: string): -1 | 0 {
  return selectedKey === key ? 0 : -1;
}
