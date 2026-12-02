import type { WorkspaceTabLaunchItem } from "@/workspace-tabs/launcher";

/** Keep the compact tab switcher focused on Agent, Terminal, and configured terminal profiles. */
export function selectMobileSwitcherLaunchItems(
  items: readonly WorkspaceTabLaunchItem[],
): WorkspaceTabLaunchItem[] {
  return items.filter(
    (item) =>
      item.id === "agent" || item.id === "terminal" || item.id.startsWith("terminal-profile:"),
  );
}
