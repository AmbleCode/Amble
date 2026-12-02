import type { ReaderKeyAction } from "@/features/file-previews/reader-chrome";

export type OfficeKeyEffect =
  | { type: "open-find" }
  | { type: "close-find" }
  | { type: "slide"; index: number }
  | { type: "part"; index: number };

export interface OfficeKeyState {
  presentation: boolean;
  slide: number;
  slides: number;
  part: number;
  parts: number;
  findOpen: boolean;
}

/**
 * What a reader key does here. Slides move with the unit keys, parts with Page Up/Down; a
 * document has no units, so those keys are left to the browser. Returns null when the key is
 * not used (the page then scrolls normally).
 */
export function officeKeyEffect(
  action: ReaderKeyAction,
  s: OfficeKeyState,
): OfficeKeyEffect | null {
  if (action === "find") return { type: "open-find" };
  if (action === "close") return s.findOpen ? { type: "close-find" } : null;
  if (action === "previous-page" && s.parts > 1 && s.part > 0)
    return { type: "part", index: s.part - 1 };
  if (action === "next-page" && s.parts > 1 && s.part < s.parts - 1)
    return { type: "part", index: s.part + 1 };
  if (!s.presentation) return null;
  const last = s.slides - 1;
  const target: Partial<Record<ReaderKeyAction, number>> = {
    "previous-unit": s.slide - 1,
    "next-unit": s.slide + 1,
    "first-unit": 0,
    "last-unit": last,
  };
  const index = target[action];
  if (index === undefined || index < 0 || index > last || index === s.slide) return null;
  return { type: "slide", index };
}
