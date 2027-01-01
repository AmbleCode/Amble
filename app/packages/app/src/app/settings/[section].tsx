// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { Redirect, useLocalSearchParams } from "expo-router";
import { useMemo } from "react";
import { useHostRuntimeBootstrapState } from "@/app/_layout";
import { HostRouteBootstrapBoundary } from "@/components/host-route-bootstrap-boundary";
import { useLocalDaemonServerIdState } from "@/hooks/use-is-local-daemon";
import { isAmbleCloudAvailable } from "@/features/cloud/amble-cloud";
import { useHosts } from "@/runtime/host-runtime";
import { useLastWorkspaceSelection } from "@/stores/navigation-active-workspace-store";
import { orderHostsLocalFirst, resolveActiveHostServerId } from "@/types/host-connection";
import { LazySettingsScreen } from "@/screens/lazy-settings-screen";
import { StartupSplashScreen } from "@/screens/startup-splash-screen";
import {
  buildSettingsHostSectionRoute,
  buildSettingsRoute,
  buildSettingsSectionRoute,
  isSettingsSectionSlug,
  type HostSectionSlug,
  normalizeSettingsSectionSlug,
  type SettingsSectionSlug,
} from "@/utils/host-routes";

// COMPAT(settingsDaemonRedirect): added 2026-07-08, remove after 2027-01-08.
function SettingsDaemonRedirect() {
  const hosts = useHosts();
  const localDaemon = useLocalDaemonServerIdState();
  const bootstrapState = useHostRuntimeBootstrapState();

  if (localDaemon.status === "loading") {
    return <StartupSplashScreen bootstrapState={bootstrapState} />;
  }

  if (
    localDaemon.status === "resolved" &&
    localDaemon.serverId !== null &&
    hosts.some((host) => host.serverId === localDaemon.serverId)
  ) {
    return <Redirect href={buildSettingsHostSectionRoute(localDaemon.serverId, "daemon")} />;
  }

  return <Redirect href={buildSettingsRoute()} />;
}

// COMPAT(settingsRemovedSlugRedirect): a removed device slug opens its new computer home on the
// selected computer: Marketplace opens Explore, and Voice and Pair a device are
// computer pages. /settings/bots is the same kind of short link to the selected computer's Bots
// page. With no computer the link lands on Settings home.
const REMOVED_DEVICE_SLUG_HOME: Readonly<Record<string, HostSectionSlug>> = {
  marketplace: "explore",
  plugins: "explore",
  explore: "explore",
  skills: "skills",
  integrations: "integrations",
  voice: "voice",
  "pair-device": "devices",
  bots: "bots",
};

function SettingsHostSectionRedirect({
  section,
  bot,
}: {
  section: HostSectionSlug;
  /** Kept on a Bots page link so it still opens that Bot. */
  bot?: string;
}) {
  const hosts = useHosts();
  const localDaemon = useLocalDaemonServerIdState();
  const bootstrapState = useHostRuntimeBootstrapState();
  const selection = useLastWorkspaceSelection();
  if (localDaemon.status === "loading") {
    return <StartupSplashScreen bootstrapState={bootstrapState} />;
  }
  const localServerId = localDaemon.status === "resolved" ? localDaemon.serverId : null;
  const serverId = resolveActiveHostServerId({
    selectedServerId: selection?.serverId ?? null,
    localServerId,
    hosts,
    orderedHosts: orderHostsLocalFirst(hosts, localServerId),
  });
  if (!serverId) return <Redirect href={buildSettingsRoute()} />;
  const href = buildSettingsHostSectionRoute(serverId, section);
  return (
    <Redirect
      href={
        section === "bots" && typeof bot === "string"
          ? `${href}?bot=${encodeURIComponent(bot)}`
          : href
      }
    />
  );
}

export default function SettingsSectionRoute() {
  const params = useLocalSearchParams<{ section?: string; addHost?: string; bot?: string }>();
  const rawSection = typeof params.section === "string" ? params.section : "";
  const openAddHostIntent = typeof params.addHost === "string" ? params.addHost : null;
  const normalized = normalizeSettingsSectionSlug(rawSection);
  const section: SettingsSectionSlug = normalized ?? "general";
  const view = useMemo(() => ({ kind: "section" as const, section }), [section]);
  const bootstrapState = useHostRuntimeBootstrapState();

  // Shared Content and Shared chats are one page.
  if (rawSection === "shared-apps" || rawSection === "shared-chats")
    return <Redirect href="/viewer" />;

  // COMPAT(settingsTerminalRedirect): Terminal settings became a section of Chat; an old link
  // opens Chat. Added 2026-11-12, remove after 2027-05-12.
  if (rawSection === "terminal") return <Redirect href={buildSettingsSectionRoute("chat")} />;

  if (rawSection === "amble-cloud" && !isAmbleCloudAvailable())
    return <Redirect href={buildSettingsRoute()} />;

  const removedSlugHome = REMOVED_DEVICE_SLUG_HOME[rawSection];
  if (removedSlugHome) {
    return (
      <HostRouteBootstrapBoundary>
        <SettingsHostSectionRedirect section={removedSlugHome} bot={params.bot} />
      </HostRouteBootstrapBoundary>
    );
  }

  // COMPAT(settingsDaemonRedirect): added 2026-07-08, remove after 2027-01-08.
  if (rawSection === "daemon") {
    return (
      <HostRouteBootstrapBoundary>
        <SettingsDaemonRedirect />
      </HostRouteBootstrapBoundary>
    );
  }

  if (normalized && !isSettingsSectionSlug(rawSection)) {
    return <Redirect href={buildSettingsSectionRoute(normalized)} />;
  }

  // The built-in host is still starting: keep this section's address and show the splash.
  if (bootstrapState.storeReady === false)
    return <StartupSplashScreen bootstrapState={bootstrapState} />;

  return <LazySettingsScreen view={view} openAddHostIntent={openAddHostIntent} />;
}
