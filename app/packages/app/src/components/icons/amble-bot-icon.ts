import { createLucideIcon } from "lucide-react-native";

/**
 * Amble's mark for Bots: a calm assistant head with a spark on its antenna.
 * Drawn on the 24px stroke grid, so it takes `size`, `color` and `strokeWidth`
 * exactly like the other sidebar icons. Original artwork, not a Lucide glyph.
 */
export const AmbleBotIcon = createLucideIcon("AmbleBot", [
  ["rect", { x: "4", y: "9", width: "16", height: "11", rx: "4", key: "head" }],
  ["path", { d: "M12 9V6.6", key: "stem" }],
  ["circle", { cx: "12", cy: "4.6", r: "1.6", key: "spark" }],
  ["path", { d: "M9 13.4v1.8M15 13.4v1.8", key: "eyes" }],
  ["path", { d: "M2 13.5v2M22 13.5v2", key: "ears" }],
]);
