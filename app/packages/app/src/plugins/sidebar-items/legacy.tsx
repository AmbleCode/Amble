// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { router, usePathname } from "expo-router";
import { useCallback, useMemo } from "react";
import { SidebarHeaderRow } from "@/components/sidebar/sidebar-header-row";
import { usePanelStore } from "@/stores/panel-store";
import { rememberPluginContributionHost } from "../contribution-host";
import { pluginIconComponent } from "../icons";
import { FooterIconButton } from "@/components/sidebar/sidebar-footer-icon-button";
import { DensityIcon } from "@/components/ui/density-icon";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import type { SidebarItemPresentation } from "./frame";
import { buildPluginSurfaceRoute, hostIdFromPathname } from "../routes";
import { selectPluginSidebarTarget, type PluginSidebarGroup } from "../sidebar-groups";

// COMPAT(pluginSidebarAliases): added in v0.11.0, remove after 2027-03-29
/**
 * An `addSidebarItem({ id, title, icon, surface })` row. It opens `/sidebar/<id>`, so the screen's
 * header and host switcher belong to this item.
 */
export function LegacyPluginSidebarRow({
  group,
  onBeforeNavigate,
  presentation,
}: {
  group: Extract<PluginSidebarGroup, { kind: "legacy" }>;
  onBeforeNavigate?: () => void;
  presentation?: SidebarItemPresentation;
}) {
  const pathname = usePathname();
  const identity = { kind: "sidebar", id: group.contributionId } as const;
  const target = selectPluginSidebarTarget(group, hostIdFromPathname(pathname));
  const route = buildPluginSurfaceRoute(target.plugin.serverId, group.pluginId, identity);
  const isActive = group.targets.some(
    (candidate) =>
      pathname === buildPluginSurfaceRoute(candidate.plugin.serverId, group.pluginId, identity),
  );
  const navigate = useCallback(() => {
    rememberPluginContributionHost(group.key, target.plugin.serverId);
    onBeforeNavigate?.();
    usePanelStore.getState().showMobileAgent();
    router.push(route);
  }, [group.key, onBeforeNavigate, route, target.plugin.serverId]);
  const testID = `plugin-sidebar-${group.pluginId}-${group.contributionId}`;
  const Icon = pluginIconComponent(group.icon);
  const menuLeading = useMemo(
    () => <DensityIcon icon={Icon} size="sm" color="foregroundMuted" />,
    [Icon],
  );
  if (presentation === "rail") {
    return (
      <FooterIconButton
        testID={testID}
        label={group.title}
        icon={Icon}
        active={isActive}
        current={isActive}
        onPress={navigate}
      />
    );
  }
  if (presentation === "menu") {
    return (
      <DropdownMenuItem testID={testID} leading={menuLeading} onSelect={navigate}>
        {group.title}
      </DropdownMenuItem>
    );
  }
  return (
    <SidebarHeaderRow
      icon={Icon}
      label={group.title}
      onPress={navigate}
      isActive={isActive}
      testID={testID}
      variant="compact"
    />
  );
}
