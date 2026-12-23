import { create } from "zustand";
import type { SidebarGroupMode } from "@/stores/sidebar-view-store";
import type { SidebarWorkspaceEntry } from "@/hooks/use-sidebar-workspaces-list";

export type LibraryView = "library" | "working";

/** Transient presentation only: saved sidebar preferences remain untouched. */
export const useLibraryView = create<{
  view: LibraryView;
  setView: (view: LibraryView) => void;
}>((set) => ({ view: "library", setView: (view) => set({ view }) }));

export function libraryGroupMode(view: LibraryView, saved: SidebarGroupMode): SidebarGroupMode {
  return view === "working" ? "status" : saved;
}

export function belongsInWorking(
  workspace: Pick<SidebarWorkspaceEntry, "statusBucket" | "hasRunningScripts">,
): boolean {
  return workspace.statusBucket !== "done" || workspace.hasRunningScripts;
}

export function workspaceActivityLabel(
  bucket: SidebarWorkspaceEntry["statusBucket"],
): string | null {
  switch (bucket) {
    case "needs_input":
      return "Needs input";
    case "attention":
      return "Ready to review";
    case "failed":
      return "Failed";
    case "running":
      return "Working";
    case "waiting":
      return "Waiting";
    case "done":
      return null;
  }
}
