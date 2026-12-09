import { router, usePathname, type Href } from "expo-router";
import {
  Activity,
  Files,
  AppWindow,
  CalendarClock,
  History,
  FolderOpen,
  Plus,
  Search,
  Timer,
  type LucideIcon,
} from "lucide-react-native";
import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { AmbleBotIcon } from "@/components/icons/amble-bot-icon";
import { usePreloadBots } from "@/components/sidebar/use-preload-bots";
import { useShortcutKeys } from "@/hooks/use-shortcut-keys";
import { canCreateWorktreeForProjectKind } from "@/projects/host-projects";
import { useHostFeature } from "@/runtime/host-features";
import {
  builtinSidebarNavLabelKey,
  builtinSidebarNavShortcutAction,
  type BuiltinSidebarNavId,
} from "@/sidebar-nav/model";
import { useKeyboardShortcutsStore } from "@/stores/keyboard-shortcuts-store";
import { useActiveWorkspaceSelection } from "@/stores/navigation-active-workspace-store";
import { useWorkspace } from "@/stores/session-store-hooks";
import {
  buildActivityRoute,
  buildOpenProjectRoute,
  buildNewWorkspaceRoute,
  buildSchedulesRoute,
  buildSessionsRoute,
  buildWaitingRoute,
} from "@/utils/host-routes";

export interface SidebarNavAction {
  id: BuiltinSidebarNavId;
  label: string;
  icon: LucideIcon;
  isActive: boolean;
  shortcutKeys: ReturnType<typeof useShortcutKeys>;
  testID: string;
  onPress(): void;
}

/**
 * The built-in top-level navigation actions, with their labels, icons, active
 * state and shortcuts.
 *
 * One source of truth for both presentations: the desktop sidebar list and the
 * compact overflow menu. Add an action here and both pick it up; duplicating the
 * handlers is how the two drift apart.
 */
export function useSidebarNavActions(): Record<SidebarNavAction["id"], SidebarNavAction> {
  const { t } = useTranslation();
  const pathname = usePathname();
  usePreloadBots();

  const activeWorkspaceSelection = useActiveWorkspaceSelection();
  const activeWorkspaceServerId = activeWorkspaceSelection?.serverId ?? null;
  const activeWorkspaceId = activeWorkspaceSelection?.workspaceId ?? null;
  const activeWorkspace = useWorkspace(activeWorkspaceServerId, activeWorkspaceId);
  const supportsWorkspaceMultiplicity = useHostFeature(
    activeWorkspaceServerId,
    "workspaceMultiplicity",
  );
  const canUseActiveWorkspaceContext = Boolean(
    activeWorkspace &&
    (supportsWorkspaceMultiplicity || canCreateWorktreeForProjectKind(activeWorkspace.projectKind)),
  );

  const setCommandCenterOpen = useKeyboardShortcutsStore((state) => state.setCommandCenterOpen);

  const openNewWorkspace = useCallback(() => {
    router.push(
      activeWorkspaceServerId
        ? buildNewWorkspaceRoute(
            activeWorkspace && canUseActiveWorkspaceContext
              ? {
                  serverId: activeWorkspaceServerId,
                  sourceDirectory: activeWorkspace.projectRootPath,
                  projectId: activeWorkspace.projectId,
                }
              : { serverId: activeWorkspaceServerId },
          )
        : buildNewWorkspaceRoute(),
    );
  }, [activeWorkspace, activeWorkspaceServerId, canUseActiveWorkspaceContext]);

  const openActivity = useCallback(() => router.push(buildActivityRoute() as Href), []);
  const openLibrary = useCallback(() => router.push(buildOpenProjectRoute()), []);
  // Shared apps are a different grant from a project this device develops, so they open the
  // restricted app-only viewer and never a workspace or a Studio tab.
  const openSharedApps = useCallback(() => router.push("/viewer" as Href), []);
  const openHistory = useCallback(() => router.push(buildSessionsRoute()), []);
  const openSearch = useCallback(() => setCommandCenterOpen(true), [setCommandCenterOpen]);
  const openSchedules = useCallback(() => router.push(buildSchedulesRoute()), []);
  const openWaiting = useCallback(() => router.push(buildWaitingRoute()), []);

  const newWorkspaceShortcuts = useShortcutKeys(builtinSidebarNavShortcutAction("new-workspace"));
  const searchShortcuts = useShortcutKeys(builtinSidebarNavShortcutAction("search"));

  return useMemo(
    () => ({
      library: {
        id: "library",
        label: t(builtinSidebarNavLabelKey("library")),
        icon: FolderOpen,
        isActive: pathname === "/open-project",
        shortcutKeys: null,
        testID: "sidebar-library",
        onPress: openLibrary,
      },
      "new-workspace": {
        id: "new-workspace",
        label: t(builtinSidebarNavLabelKey("new-workspace")),
        icon: Plus,
        isActive: pathname === "/new",
        shortcutKeys: newWorkspaceShortcuts,
        testID: "sidebar-global-new-workspace",
        onPress: openNewWorkspace,
      },
      activity: {
        id: "activity",
        label: t(builtinSidebarNavLabelKey("activity")),
        icon: Activity,
        isActive: pathname === "/activity",
        shortcutKeys: null,
        testID: "sidebar-activity",
        onPress: openActivity,
      },
      artifacts: {
        id: "artifacts",
        label: t(builtinSidebarNavLabelKey("artifacts")),
        icon: Files,
        isActive: pathname === "/artifacts",
        shortcutKeys: null,
        testID: "sidebar-artifacts",
        onPress: () => router.push("/artifacts" as Href),
      },
      dots: {
        id: "dots",
        label: t(builtinSidebarNavLabelKey("dots")),
        icon: AmbleBotIcon,
        isActive: pathname === "/dots",
        shortcutKeys: null,
        testID: "sidebar-dots",
        onPress: () => router.push("/dots" as Href),
      },
      history: {
        id: "history",
        label: t(builtinSidebarNavLabelKey("history")),
        icon: History,
        isActive: pathname.includes("/sessions"),
        shortcutKeys: null,
        testID: "sidebar-sessions",
        onPress: openHistory,
      },
      "shared-apps": {
        id: "shared-apps",
        label: t(builtinSidebarNavLabelKey("shared-apps")),
        icon: AppWindow,
        isActive: pathname === "/viewer",
        shortcutKeys: null,
        testID: "sidebar-shared-apps",
        onPress: openSharedApps,
      },
      search: {
        id: "search",
        label: t(builtinSidebarNavLabelKey("search")),
        icon: Search,
        isActive: false,
        shortcutKeys: searchShortcuts,
        testID: "sidebar-search",
        onPress: openSearch,
      },
      schedules: {
        id: "schedules",
        label: t(builtinSidebarNavLabelKey("schedules")),
        icon: CalendarClock,
        isActive: pathname.includes("/schedules"),
        shortcutKeys: null,
        testID: "sidebar-schedules",
        onPress: openSchedules,
      },
      waiting: {
        id: "waiting",
        label: t(builtinSidebarNavLabelKey("waiting")),
        icon: Timer,
        isActive: pathname === "/waiting",
        shortcutKeys: null,
        testID: "sidebar-waiting",
        onPress: openWaiting,
      },
    }),
    [
      newWorkspaceShortcuts,
      openActivity,
      openHistory,
      openLibrary,
      openNewWorkspace,
      openSchedules,
      openSearch,
      openSharedApps,
      openWaiting,
      pathname,
      searchShortcuts,
      t,
    ],
  );
}
