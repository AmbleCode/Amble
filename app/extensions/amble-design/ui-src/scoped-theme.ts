// Upstream puts its theme class on <html>; Amble owns that element, so use the interface root.
export * from "../upstream/apps/desktop/src/renderer/src/store/slices/theme";

export function applyThemeClass(theme: "light" | "dark"): void {
  document.querySelector(".codesign-root")?.classList.toggle("dark", theme === "dark");
}
