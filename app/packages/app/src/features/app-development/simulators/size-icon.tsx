/**
 * One icon per size class, told apart by outline and proportion rather than by a few pixels: a short
 * phone with a home button, a tall slim one with a camera pill, a squat upright tablet and a wide
 * one lying down. Drawn on Lucide's 24 point grid with its round 1.5 stroke.
 */
import Watch from "lucide-react-native/icons/watch";
import TabletSmartphone from "lucide-react-native/icons/tablet-smartphone";
import Svg, { Line, Rect } from "react-native-svg";
import { withUnistyles } from "react-native-unistyles";
import { mutedIconColorMapping } from "@/components/ui/icon-color";
import type { DeviceSizeClass } from "./size-class";

const STROKE = 1.5;

interface Shape {
  body: { x: number; y: number; width: number; height: number; rx: number };
  /** The one detail that says which end is which. */
  mark: { x1: number; y1: number; x2: number; y2: number }[];
}

const SHAPES: Record<Exclude<DeviceSizeClass, "watch" | "unknown">, Shape> = {
  // Short body with the forehead and chin of a home button phone.
  "phone-small": {
    body: { x: 7, y: 5, width: 10, height: 15, rx: 2 },
    mark: [
      { x1: 7, y1: 8, x2: 17, y2: 8 },
      { x1: 7, y1: 16.5, x2: 17, y2: 16.5 },
    ],
  },
  // Full height, slim, rounder corners and a camera pill.
  "phone-large": {
    body: { x: 6.5, y: 1.5, width: 11, height: 21, rx: 3.5 },
    mark: [{ x1: 10.5, y1: 4.75, x2: 13.5, y2: 4.75 }],
  },
  // Nearly as wide as it is tall, with a home bar.
  "tablet-small": {
    body: { x: 3.5, y: 3, width: 17, height: 18, rx: 1.5 },
    mark: [{ x1: 9.5, y1: 18, x2: 14.5, y2: 18 }],
  },
  // Lying down, the widest of all, with the camera on the side.
  "tablet-large": {
    body: { x: 1, y: 4.5, width: 22, height: 15, rx: 1.5 },
    mark: [{ x1: 20, y1: 10.5, x2: 20, y2: 13.5 }],
  },
};

export function DeviceSizeGlyph({
  sizeClass,
  size = 22,
  color = "currentColor",
}: {
  sizeClass: DeviceSizeClass;
  size?: number;
  color?: string;
}) {
  if (sizeClass === "watch") return <Watch size={size} color={color} strokeWidth={STROKE} />;
  if (sizeClass === "unknown")
    return <TabletSmartphone size={size} color={color} strokeWidth={STROKE} />;
  const shape = SHAPES[sizeClass];
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={STROKE}
      strokeLinecap="round"
      strokeLinejoin="round"
      testID={`device-size-${sizeClass}`}
    >
      <Rect {...shape.body} />
      {shape.mark.map((line) => (
        <Line key={`${line.x1}:${line.y1}`} {...line} />
      ))}
    </Svg>
  );
}

/** The glyph in the theme's quiet icon colour. Decorative: the row's text names the device. */
export const DeviceSizeIcon = withUnistyles(DeviceSizeGlyph, mutedIconColorMapping);
