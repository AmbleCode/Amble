// Class names onto theme-reactive styles. The table lives in `class-table.ts`; this sheet resolves a
// view's `className` inside the app's stylesheet, so a theme change restyles the view without a
// React render (`app/docs/unistyles.md`).
import { StyleSheet } from "react-native-unistyles";
import { resolveClassName, type ClassState } from "./class-table";

export const classSheet = StyleSheet.create((theme) => ({
  classes: (className: string, state: ClassState) => resolveClassName(theme, className, state),
}));

/** The style for `className` in `state`, or null when there is none. */
export function classStyleOf(className: string | undefined, state: ClassState = "rest") {
  return className ? classSheet.classes(className, state) : null;
}
