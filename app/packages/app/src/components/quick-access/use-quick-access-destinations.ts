import { useMemo } from "react";
import { useSidebarNavActions } from "@/components/sidebar/use-sidebar-nav-actions";
import { useSharedAppsNavState } from "@/components/sidebar/use-shared-apps-nav";
import { useActivityCounts } from "@/features/navigation/activity/hooks";
import { useVisibleSidebarNavItems } from "@/sidebar-nav";
import type { BuiltinSidebarNavItem, PluginSidebarNavItem } from "@/sidebar-nav/model";

/**
 * The destinations Settings > Sidebar switches on, in the saved order: the one list the icon bar
 * and the wide sidebar's top rows both draw, so they cannot disagree about what exists.
 * `includePlugin` picks which plugin header items this surface carries.
 */
export function useQuickAccessDestinations(includePlugin: (pluginId: string) => boolean) {
  const actions = useSidebarNavActions();
  const activity = useActivityCounts();
  const sharedApps = useSharedAppsNavState();
  const navItems = useVisibleSidebarNavItems();
  const destinations = useMemo(
    () =>
      navItems.filter(
        (item): item is BuiltinSidebarNavItem<"header"> =>
          item.kind === "builtin" &&
          // Home already opens New Chat.
          // Every other switched-on item gets an entry, including Shared Content before
          // anything has been shared: its page has its own empty state.
          item.id !== "new-workspace" &&
          Boolean(actions[item.id]),
      ),
    [actions, navItems],
  );
  const pluginItems = useMemo(
    () =>
      navItems.filter(
        (item): item is PluginSidebarNavItem<"header"> =>
          item.kind === "plugin" && includePlugin(item.group.pluginId),
      ),
    [includePlugin, navItems],
  );
  /** Both kinds together, for a surface that lists them in one column in the saved order. */
  const ordered = useMemo(
    () =>
      navItems.filter(
        (item) =>
          destinations.some((entry) => entry.key === item.key) ||
          pluginItems.some((entry) => entry.key === item.key),
      ),
    [destinations, navItems, pluginItems],
  );
  return { actions, destinations, pluginItems, ordered, activity, sharedApps };
}
