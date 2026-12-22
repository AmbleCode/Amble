import type { LucideIcon, LucideProps } from "lucide-react-native";
import { createElement, forwardRef } from "react";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { useIconStrokeWidth } from "@/components/ui/icon-stroke";

/**
 * Amble's mark for Bots: a calm assistant head with a spark on its antenna.
 * Drawn on the 24px stroke grid, so it takes `size`, `color` and `strokeWidth`
 * exactly like the other sidebar icons. Original artwork, not a Lucide glyph.
 */
export const AmbleBotIcon: LucideIcon = forwardRef<Svg, LucideProps>(function AmbleBotIcon(
  { size = 24, color = "currentColor", strokeWidth, ...props },
  ref,
) {
  const appStrokeWidth = useIconStrokeWidth();
  return createElement(
    Svg,
    {
      ref,
      width: size,
      height: size,
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: color,
      strokeWidth: strokeWidth ?? appStrokeWidth,
      strokeLinecap: "round",
      strokeLinejoin: "round",
      ...props,
    },
    createElement(Rect, { x: "4", y: "9", width: "16", height: "11", rx: "4" }),
    createElement(Path, { d: "M12 9V6.6" }),
    createElement(Circle, { cx: "12", cy: "4.6", r: "1.6" }),
    createElement(Path, { d: "M9 13.4v1.8M15 13.4v1.8" }),
    createElement(Path, { d: "M2 13.5v2M22 13.5v2" }),
  );
});
