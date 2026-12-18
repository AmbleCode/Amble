// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { create } from "zustand";
import type { CommandCenterTab } from "@/command-center/tabs";
import type { SidebarShortcutWorkspaceTarget } from "@/utils/sidebar-shortcuts";

const SHORTCUT_BADGE_DELAY_MS = 150;

interface KeyboardShortcutsState {
  commandCenterOpen: boolean;
  /** The tab the open command center shows. Every opening starts on the tab it asks for. */
  commandCenterTab: CommandCenterTab;
  /** Archived lists every archived agent, not only the latest few. Cleared on close. */
  commandCenterArchivedAgentsExpanded: boolean;
  shortcutsDialogOpen: boolean;
  capturingShortcut: boolean;
  altDown: boolean;
  cmdOrCtrlDown: boolean;
  showShortcutBadges: boolean;
  /** Sidebar-visible workspace targets (up to 9), in top-to-bottom visual order. */
  sidebarShortcutWorkspaceTargets: SidebarShortcutWorkspaceTarget[];

  setCommandCenterOpen: (open: boolean, tab?: CommandCenterTab) => void;
  setCommandCenterTab: (tab: CommandCenterTab) => void;
  /** Opens Command Center on `tab`, or switches the open one to it. */
  showCommandCenterTab: (tab: CommandCenterTab) => void;
  expandCommandCenterArchivedAgents: () => void;
  setShortcutsDialogOpen: (open: boolean) => void;
  setCapturingShortcut: (capturing: boolean) => void;
  setAltDown: (down: boolean) => void;
  setCmdOrCtrlDown: (down: boolean) => void;
  setSidebarShortcutWorkspaceTargets: (targets: SidebarShortcutWorkspaceTarget[]) => void;
  resetModifiers: () => void;
}

let badgeTimer: ReturnType<typeof setTimeout> | null = null;

function updateBadgeTimer(
  set: (partial: Partial<KeyboardShortcutsState>) => void,
  get: () => KeyboardShortcutsState,
) {
  const { altDown, cmdOrCtrlDown } = get();
  const modifierDown = altDown || cmdOrCtrlDown;

  if (badgeTimer) {
    clearTimeout(badgeTimer);
    badgeTimer = null;
  }

  if (modifierDown) {
    badgeTimer = setTimeout(() => {
      set({ showShortcutBadges: true });
    }, SHORTCUT_BADGE_DELAY_MS);
  } else {
    set({ showShortcutBadges: false });
  }
}

export const useKeyboardShortcutsStore = create<KeyboardShortcutsState>((set, get) => ({
  commandCenterOpen: false,
  commandCenterTab: "all",
  commandCenterArchivedAgentsExpanded: false,
  shortcutsDialogOpen: false,
  capturingShortcut: false,
  altDown: false,
  cmdOrCtrlDown: false,
  showShortcutBadges: false,
  sidebarShortcutWorkspaceTargets: [],

  setCommandCenterOpen: (open, tab = "all") =>
    set({
      commandCenterOpen: open,
      commandCenterTab: open ? tab : "all",
      commandCenterArchivedAgentsExpanded: false,
    }),
  setCommandCenterTab: (tab) => set({ commandCenterTab: tab }),
  showCommandCenterTab: (tab) => {
    if (!get().commandCenterOpen) {
      get().setCommandCenterOpen(true, tab);
      return;
    }
    set({ commandCenterTab: tab });
  },
  expandCommandCenterArchivedAgents: () => set({ commandCenterArchivedAgentsExpanded: true }),
  setShortcutsDialogOpen: (open) => set({ shortcutsDialogOpen: open }),
  setCapturingShortcut: (capturing) => set({ capturingShortcut: capturing }),
  setAltDown: (down) => {
    set({ altDown: down });
    updateBadgeTimer(set, get);
  },
  setCmdOrCtrlDown: (down) => {
    set({ cmdOrCtrlDown: down });
    updateBadgeTimer(set, get);
  },
  setSidebarShortcutWorkspaceTargets: (targets) =>
    set({ sidebarShortcutWorkspaceTargets: targets }),
  resetModifiers: () => {
    set({ altDown: false, cmdOrCtrlDown: false });
    updateBadgeTimer(set, get);
  },
}));
