import type { Theme } from "@/styles/theme";

/** Smallest height of the Add project button on touch layouts. */
export const ADD_PROJECT_TOUCH_MIN_HEIGHT = 44;
export const ADD_PROJECT_POINTER_MIN_HEIGHT = 36;

/**
 * Add project is a quiet control: the outline Button variant draws it on the sidebar's own
 * surface (transparent fill) with the thin neutral border the computer selector above it uses.
 * The shared Button is squarer than Amble's was, so the radius is Amble's `lg` (8) here and
 * the label (see `addProjectLabelTokens`) keeps Amble's lighter weight. Focus ring, icon and
 * pressed state stay with the shared Button.
 */
export function addProjectButtonTokens(theme: Pick<Theme, "colors" | "borderRadius">) {
  return { borderColor: theme.colors.border, borderRadius: theme.borderRadius.lg };
}

/** The shared Button label is medium weight; Amble's Add project label was regular weight. */
export function addProjectLabelTokens(theme: Pick<Theme, "fontWeight">) {
  return { fontWeight: theme.fontWeight.normal };
}
