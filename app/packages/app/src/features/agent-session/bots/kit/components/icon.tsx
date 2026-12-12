import type { ComponentType } from "react";
import { withUnistyles } from "react-native-unistyles";
import { ICON_SIZE, ICON_STROKE_WIDTH, type Theme } from "@/styles/theme";
import {
  BOTS_ROLES,
  botsColors,
  SHARED_SOURCE_COLORS,
  type BotsRole,
  type SharedSourceColor,
} from "../tokens";

/** An icon the kit draws: a Lucide glyph, or anything that takes the same props. */
export type KitIcon = ComponentType<{
  size?: number;
  color?: string;
  strokeWidth?: number;
  accessible?: boolean;
}>;

/** The smallest drawn size kept as asked: an empty list's glyph is an illustration, not a control. */
const ILLUSTRATION = 28;

/** The app's icon step for a size a shared screen asks for (`DESIGN.md` §3 Icons). */
export function kitIconSize(size: number): number {
  if (size >= ILLUSTRATION) return size;
  return size <= ICON_SIZE.sm ? ICON_SIZE.sm : ICON_SIZE.md;
}

/**
 * The role an icon color names. Shared screens write `accent-<name>` with their own color names
 * (`accent-muted` is the quiet text color); kit code passes a Bots role directly.
 */
export function iconRole(color: string): BotsRole {
  const name = color.startsWith("accent-") ? color.slice("accent-".length) : color;
  if (name in SHARED_SOURCE_COLORS) return SHARED_SOURCE_COLORS[name as SharedSourceColor];
  if (name in BOTS_ROLES) return name as BotsRole;
  return "foreground";
}

function Glyph({
  icon: Drawn,
  role,
  size,
  palette,
}: {
  icon: KitIcon;
  role: BotsRole;
  size: number;
  palette?: Record<BotsRole, string>;
}) {
  return (
    <Drawn size={size} color={palette?.[role]} strokeWidth={ICON_STROKE_WIDTH} accessible={false} />
  );
}

const ThemedGlyph = withUnistyles(Glyph, (theme: Theme) => ({ palette: botsColors(theme) }));

/**
 * A glyph in a role's color, at the app's icon steps and stroke. `strokeWidth` is accepted for
 * shared screens and not used: Bots draws every icon at the app's stroke.
 */
export function Icon({
  icon,
  size = 20,
  color = "accent-foreground",
}: {
  icon: KitIcon;
  size?: number;
  color?: string;
  strokeWidth?: number;
}) {
  return <ThemedGlyph icon={icon} role={iconRole(color)} size={kitIconSize(size)} />;
}

/** A kit icon as a button's leading glyph, in the color the button gives it. */
export function buttonGlyph(Drawn: KitIcon) {
  return function ButtonGlyph(color: string) {
    return (
      <Drawn size={ICON_SIZE.md} color={color} strokeWidth={ICON_STROKE_WIDTH} accessible={false} />
    );
  };
}
