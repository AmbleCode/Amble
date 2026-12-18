// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { HostMenuItem } from "@/components/hosts/host-menu-item";
import { MenuItem, type MenuPageDefinition } from "@/components/ui/menu";
import { CHAT_PROJECT_VIEW_KEY } from "@/projects/chat-project";
import { useHosts } from "@/runtime/host-runtime";
import { useSidebarViewStore } from "@/stores/sidebar-view-store";

export const CHAT_HOST_FILTER_MENU_PAGE_ID = "chatHostFilter";

/**
 * The Chats group mixes managed Chats folders from every computer under one header. This menu
 * filters that list to one or more of those computers, using the same host filter as the sidebar.
 */
export function useChatHostFilterMenu(projectViewKey: string): {
  enabled: boolean;
  active: boolean;
  value: string | undefined;
  pages: MenuPageDefinition[];
} {
  const { t } = useTranslation();
  const hosts = useHosts();
  const hostFilters = useSidebarViewStore((state) => state.hostFilters);
  const toggleHostFilter = useSidebarViewStore((state) => state.toggleHostFilter);
  const clearHostFilters = useSidebarViewStore((state) => state.clearHostFilters);
  const enabled = projectViewKey === CHAT_PROJECT_VIEW_KEY && hosts.length > 1;
  const hostLabel = useCallback(
    (serverId: string, label?: string | null) => label?.trim() || serverId,
    [],
  );
  const value = useMemo(() => {
    if (hostFilters.length === 0) return t("sidebar.chatHostFilter.all");
    if (hostFilters.length !== 1) return undefined;
    const selected = hosts.find((host) => host.serverId === hostFilters[0]);
    return selected ? hostLabel(selected.serverId, selected.label) : hostFilters[0];
  }, [hostFilters, hostLabel, hosts, t]);
  const pages = useMemo<MenuPageDefinition[]>(() => {
    if (!enabled) return [];
    return [
      {
        id: CHAT_HOST_FILTER_MENU_PAGE_ID,
        title: t("sidebar.chatHostFilter.label"),
        content: (
          <>
            <MenuItem
              selected={hostFilters.length === 0}
              closeOnSelect={false}
              onSelect={clearHostFilters}
              testID="sidebar-chat-host-filter-all"
            >
              {t("sidebar.chatHostFilter.all")}
            </MenuItem>
            {hosts.map((host) => (
              <HostMenuItem
                key={host.serverId}
                serverId={host.serverId}
                label={hostLabel(host.serverId, host.label)}
                selected={hostFilters.includes(host.serverId)}
                onSelect={toggleHostFilter}
                closeOnSelect={false}
                testID={`sidebar-chat-host-filter-${host.serverId}`}
              />
            ))}
          </>
        ),
      },
    ];
  }, [clearHostFilters, enabled, hostFilters, hostLabel, hosts, t, toggleHostFilter]);
  return { enabled, active: hostFilters.length > 0, value, pages };
}
