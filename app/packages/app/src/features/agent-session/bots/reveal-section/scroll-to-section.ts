import type { RefObject } from "react";
import type { ScrollView, View } from "react-native";

export interface RevealRefs {
  /** The section to bring to the top of the panel. */
  target: RefObject<View | null>;
  /** The panel's scroll content, which the section's position is measured in. */
  content: RefObject<View | null>;
  /** The scroll view around it. Absent where the panel does not own its scrolling. */
  scroll: RefObject<ScrollView | null>;
}

export function scrollToSection({ target, content, scroll }: RevealRefs, animated: boolean): void {
  const section = target.current;
  const root = content.current;
  if (!section || !root || !scroll.current) return;
  section.measureLayout(root, (_left, top) => {
    scroll.current?.scrollTo({ y: Math.max(0, top), animated });
  });
}
