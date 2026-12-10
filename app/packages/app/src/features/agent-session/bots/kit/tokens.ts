// Bots color roles. Every Bots surface draws its colors through one of these roles, and each role
// reads one key of the app theme, so a role resolves in Light, Dark, every variant theme and
// plugin themes without a value of its own. See `bots/DESIGN.md` §3.
//
// Pass the theme the surface actually renders with. A scoped add-on theme (`ChordsTheme` in
// `bots/extensions/theme.tsx`) overrides theme keys, so the roles follow it automatically.
import type { Theme } from "@/styles/theme";

type ThemeColors = Theme["colors"];
type ColorKey = {
  [Key in keyof ThemeColors]: ThemeColors[Key] extends string ? Key : never;
}[keyof ThemeColors];

/** Bots role -> the theme color it reads. */
export const BOTS_ROLES = {
  /** The app sidebar and Bots column ground. */
  frame: "surfaceSidebar",
  /** A hovered row on the frame. */
  "frame-hover": "surfaceSidebarHover",
  /** The selected row on the frame. */
  "frame-selected": "surfaceSidebarSelected",
  /** The panel a screen sits on. */
  background: "surface0",
  /** A group on the panel: a form, one Bot's card. */
  card: "surface1",
  /** Menus, popovers, sheets and dialogs. */
  popover: "popover",
  /** Quiet button fill, the chosen segment. */
  secondary: "surface3",
  /** Tracks, wells, a Bot's chat bubble ground. */
  muted: "surface2",
  /** Hover and pressed on rows and tabs (translucent). */
  "fill-hover": "interactionHighlight",
  /** Ink, strongest to quietest. */
  foreground: "foreground",
  "muted-foreground": "foregroundMuted",
  "faint-foreground": "foregroundExtraMuted",
  /** The one action per surface. */
  primary: "accent",
  /** Ink on `primary`. */
  "primary-foreground": "accentForeground",
  /** Selection (translucent). */
  "primary-tint": "accentTint",
  /** Focus, and the message box while typing. */
  ring: "ring",
  /** Every line, and every field edge. */
  border: "border",
  input: "border",
  /** Failed or deleting. */
  destructive: "statusDanger",
  /** Worked, or working. */
  success: "statusSuccess",
  /** Waits on the person. */
  warning: "statusWarning",
  /** Ink on a status fill. */
  "status-foreground": "surface0",
} as const satisfies Record<string, ColorKey>;

export type BotsRole = keyof typeof BOTS_ROLES;

/**
 * Color names shared Bots screens use in their classes -> Bots role. These follow the shared
 * screens' own component library, where two names mean something else than in the table above:
 * `accent` is the main action (Amble `primary`) and `muted` is a text color (Amble
 * `muted-foreground`); the quiet fill is `fill`. The class table maps class names through this.
 * Opacity modifiers (`bg-danger/10`) and the few arbitrary values copied classes use are the class
 * table's job, resolved onto these roles and the app's scales, not refused here.
 */
export const SHARED_SOURCE_COLORS = {
  background: "background",
  foreground: "foreground",
  surface: "card",
  "surface-foreground": "foreground",
  "surface-secondary": "muted",
  "surface-secondary-foreground": "foreground",
  "surface-tertiary": "secondary",
  "surface-tertiary-foreground": "foreground",
  overlay: "popover",
  "overlay-foreground": "foreground",
  muted: "muted-foreground",
  default: "secondary",
  "default-foreground": "foreground",
  accent: "primary",
  "accent-foreground": "primary-foreground",
  "field-background": "card",
  "field-foreground": "foreground",
  "field-placeholder": "muted-foreground",
  "field-border": "input",
  success: "success",
  "success-foreground": "status-foreground",
  warning: "warning",
  "warning-foreground": "status-foreground",
  danger: "destructive",
  "danger-foreground": "status-foreground",
  segment: "card",
  "segment-foreground": "foreground",
  border: "border",
  separator: "border",
  focus: "ring",
  link: "foreground",
  fill: "muted",
  sidebar: "frame",
  "sidebar-foreground": "foreground",
  "sidebar-accent": "frame-selected",
  "sidebar-accent-foreground": "foreground",
  "sidebar-border": "border",
} as const satisfies Record<string, BotsRole>;

export type SharedSourceColor = keyof typeof SHARED_SOURCE_COLORS;

/** The color `role` resolves to in `theme`. */
export function botsColor(theme: Pick<Theme, "colors">, role: BotsRole): string {
  return theme.colors[BOTS_ROLES[role]];
}

/** Every role resolved in `theme`. */
export function botsColors(theme: Pick<Theme, "colors">): Record<BotsRole, string> {
  const resolved = {} as Record<BotsRole, string>;
  for (const role of Object.keys(BOTS_ROLES) as BotsRole[]) {
    resolved[role] = botsColor(theme, role);
  }
  return resolved;
}

/** The color a shared screen's color name resolves to in `theme`. */
export function sharedSourceColor(theme: Pick<Theme, "colors">, name: SharedSourceColor): string {
  return botsColor(theme, SHARED_SOURCE_COLORS[name]);
}
