import { create } from "zustand";
import type { AppTargetPreference } from "@/features/mobile-viewer/app-launcher";

/** Which view is showing: the app opened beside the conversation, or the conversation itself. */
export type WorkspaceViewSelection = "app" | "native-preview" | "agent" | null;

/**
 * What the Views block of the Play menu needs from the mobile views host. The host owns startup,
 * resume and the keyboard/panel lifecycle; the menu only reads this and calls back. Published by
 * `MobileProductNavigation`, which stays mounted for the whole Studio/Agent route.
 */
export interface WorkspaceViewActions {
  selected: WorkspaceViewSelection;
  hasWorkspace: boolean;
  /** False while the chosen App destination cannot open (no project, preferences loading). */
  hasAppTarget: boolean;
  openingApp: boolean;
  /** The saved App destination is the whole desktop, so the row reads Desktop. */
  opensDesktop: boolean;
  /** The host supports a simulator preview and this workspace has a project to run in it. */
  hasNativePreview: boolean;
  openApp(): void;
  openNativePreview(): void;
}

interface WorkspaceViewActionsState {
  actions: WorkspaceViewActions | null;
  /** Set by the menu; the host's picker sheet reads it, so the menu closes before the sheet opens. */
  targetPickerOpen: boolean;
  /**
   * A destination just chosen in the sheet. The host opens it after the render that carries the
   * saved choice (and the saved preview), so it never opens the previous one.
   */
  pendingOpen: AppTargetPreference | null;
  requestOpen(target: AppTargetPreference): void;
  clearPendingOpen(): void;
  publish(actions: WorkspaceViewActions | null): void;
  setTargetPickerOpen(open: boolean): void;
}

export const useWorkspaceViewActions = create<WorkspaceViewActionsState>((set) => ({
  actions: null,
  targetPickerOpen: false,
  pendingOpen: null,
  requestOpen: (pendingOpen) => set({ pendingOpen }),
  clearPendingOpen: () => set({ pendingOpen: null }),
  publish: (actions) => set({ actions }),
  setTargetPickerOpen: (targetPickerOpen) => set({ targetPickerOpen }),
}));
