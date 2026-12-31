import { usePathname } from "expo-router";
import Monitor from "lucide-react-native/icons/monitor";
import { useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { HostPicker } from "@/components/hosts/host-picker";
import { SidebarHeaderRow } from "@/components/sidebar/sidebar-header-row";
import { FooterIconButton } from "@/components/sidebar/sidebar-footer-icon-button";
import { useAddHost } from "@/hosts/add-host";
import { openSettingsFromSidebar } from "@/navigation/settings-navigation";
import { useHostRuntimeConnectionStatus, useHosts } from "@/runtime/host-runtime";
import { useActiveWorkspaceSelection } from "@/stores/navigation-active-workspace-store";
import { usePreferredComputer } from "@/stores/preferred-computer-store";
import { hostDisplayName } from "@/types/host-connection";
import { buildSettingsHostSectionRoute, parseServerIdFromPathname } from "@/utils/host-routes";

function hostOptionTestID(serverId: string): string {
  return `sidebar-host-row-${serverId}`;
}

/** A red or green mark for the shown computer, so a lost connection stays visible. */
function ConnectionDot({ serverId, small }: { serverId: string; small: boolean }) {
  const status = useHostRuntimeConnectionStatus(serverId);
  const connected = status === "online";
  let label = "Offline";
  if (connected) label = "Connected";
  else if (status === "connecting") label = "Connecting";
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      testID="sidebar-host-connection-status"
      pointerEvents="none"
      style={[
        styles.dot,
        small && styles.dotSmall,
        connected ? styles.dotConnected : styles.dotDisconnected,
      ]}
    />
  );
}

/**
 * The computer switcher, opened over the current screen. The picked computer is where the next New
 * Chat starts; the open chat stays on its own computer.
 */
export function QuickAccessComputers({
  onBeforeNavigate,
  variant = "rail",
}: {
  onBeforeNavigate: () => void;
  /** `icon` draws it as one of the sidebar's bottom-row icons. */
  variant?: "rail" | "icon";
}) {
  const { t } = useTranslation();
  const hosts = useHosts();
  const addHost = useAddHost();
  const anchorRef = useRef<View | null>(null);
  const [open, setOpen] = useState(false);
  const activeWorkspace = useActiveWorkspaceSelection();
  const routeServerId = parseServerIdFromPathname(usePathname());
  const preferred = usePreferredComputer((state) => state.serverId);
  const select = usePreferredComputer((state) => state.select);
  const shown =
    hosts.find((host) => host.serverId === preferred) ??
    hosts.find((host) => host.serverId === activeWorkspace?.serverId) ??
    hosts.find((host) => host.serverId === routeServerId) ??
    hosts[0];
  const shownServerId = shown?.serverId ?? null;

  const manage = useCallback(() => {
    if (!shownServerId) return;
    onBeforeNavigate();
    openSettingsFromSidebar({
      workspace: activeWorkspace,
      isCompact: false,
      route: buildSettingsHostSectionRoute(shownServerId, "daemon"),
    });
  }, [activeWorkspace, onBeforeNavigate, shownServerId]);
  const toggle = useCallback(() => setOpen((value) => !value), []);

  return (
    <HostPicker
      hosts={hosts}
      value={shownServerId ?? ""}
      onSelect={select}
      open={open}
      onOpenChange={setOpen}
      anchorRef={anchorRef}
      includeAddHost
      onAddHost={addHost}
      onManageHosts={shownServerId ? manage : undefined}
      showActiveConnection
      searchable
      title={t("quickAccess.computers")}
      desktopPlacement={variant === "rail" ? "bottom-start" : "top-start"}
      desktopMinWidth={300}
      addHostTestID="sidebar-host-add"
      hostOptionTestID={hostOptionTestID}
    >
      <View>
        {variant === "icon" ? (
          <FooterIconButton
            buttonRef={anchorRef}
            icon={Monitor}
            label={t("quickAccess.computers")}
            onPress={toggle}
            active={open}
            testID="sidebar-hosts-trigger"
          />
        ) : (
          <SidebarHeaderRow
            rowRef={anchorRef}
            icon={Monitor}
            label={t("quickAccess.computers")}
            tooltip={shown ? hostDisplayName(shown) : undefined}
            onPress={toggle}
            isActive={open}
            testID="sidebar-hosts-trigger"
            variant="compact"
          />
        )}
        {shownServerId ? (
          <ConnectionDot serverId={shownServerId} small={variant === "icon"} />
        ) : null}
      </View>
    </HostPicker>
  );
}

const styles = StyleSheet.create((theme) => ({
  dot: {
    position: "absolute",
    right: 7,
    bottom: 7,
    width: 6,
    height: 6,
    borderRadius: theme.borderRadius.full,
  },
  dotSmall: { right: 3, bottom: 3 },
  dotConnected: { backgroundColor: theme.colors.statusSuccess },
  dotDisconnected: { backgroundColor: theme.colors.statusDanger },
}));
