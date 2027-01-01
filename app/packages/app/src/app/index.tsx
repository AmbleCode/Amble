// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import React, { useEffect, useState } from "react";
import { Redirect, useLocalSearchParams, usePathname } from "expo-router";
import { StartupSplashScreen } from "@/screens/startup-splash-screen";
import { useEarliestOnlineHostServerId, useHostRuntimeBootstrapState } from "@/app/_layout";
import {
  resolveStartupRoute,
  resolveWorkspaceSelectionStatus,
} from "@/navigation/host-runtime-bootstrap";
import { useStartProjects } from "@/features/navigation/start-screen";
import {
  parseRelayLinkParam,
  readRelayFragment,
  relayLandingHref,
} from "@/features/pairing/invitation-link/relay-link";
import { useHostRegistryStatus, useHosts } from "@/runtime/host-runtime";
import { useHasHydratedWorkspaces, useWorkspaceExists } from "@/stores/session-store-hooks";
import {
  useIsLastWorkspaceSelectionHydrated,
  useLastWorkspaceSelection,
} from "@/stores/navigation-active-workspace-store";
import { shouldUseDesktopDaemon } from "@/desktop/daemon/desktop-daemon";

const isDesktop = shouldUseDesktopDaemon();

// How long the splash waits for the computers to list their projects. A slow one keeps the
// usual start page.
const START_PROJECTS_WAIT_TIMEOUT_MS = 3_000;

export default function Index() {
  const pathname = usePathname();
  const params = useLocalSearchParams<{ "#"?: string | string[] }>();
  const bootstrapState = useHostRuntimeBootstrapState();
  const anyOnlineHostServerId = useEarliestOnlineHostServerId();
  const hosts = useHosts();
  const hostRegistryStatus = useHostRegistryStatus();
  const workspaceSelection = useLastWorkspaceSelection();
  const isWorkspaceSelectionLoaded = useIsLastWorkspaceSelectionHydrated();
  const workspaceSelectionServerId = workspaceSelection?.serverId ?? null;
  const workspaceSelectionWorkspaceId = workspaceSelection?.workspaceId ?? null;
  const hasHydratedWorkspaceSelectionHost = useHasHydratedWorkspaces(workspaceSelectionServerId);
  const workspaceSelectionExists = useWorkspaceExists(
    workspaceSelectionServerId,
    workspaceSelectionWorkspaceId,
  );

  const startProjects = useStartProjects();
  const [hasGivenUpOnProjects, setHasGivenUpOnProjects] = useState(false);
  const isWaitingForProjects =
    startProjects === "pending" &&
    hosts.length > 0 &&
    hostRegistryStatus === "ready" &&
    bootstrapState.startupBlocker.kind === "none";
  useEffect(() => {
    if (!isWaitingForProjects) return;
    const handle = setTimeout(() => setHasGivenUpOnProjects(true), START_PROJECTS_WAIT_TIMEOUT_MS);
    return () => clearTimeout(handle);
  }, [isWaitingForProjects]);

  // An invitation is a person's explicit destination: the daemon and CLI pairing QR put the
  // offer at the origin root, so a link can first reach this route. Resolve it before the host
  // restore or the first-run welcome, and never render the address (the fragment is a secret).
  const relayFragment = readRelayFragment(
    params["#"],
    typeof window === "undefined" ? undefined : window.location?.hash,
  );
  const relayLink = parseRelayLinkParam(relayFragment);
  if (relayLink.status === "valid" || relayLink.status === "expired") {
    return <Redirect href={relayLandingHref(relayLink.invitation.fragment)} />;
  }

  const startupRoute = resolveStartupRoute({
    route: { kind: "index", pathname },
    startupBlocker: bootstrapState.startupBlocker,
    hostRegistryStatus,
    hosts,
    anyOnlineHostServerId,
    workspaceSelection,
    workspaceSelectionStatus: resolveWorkspaceSelectionStatus({
      hasHydratedWorkspaces: hasHydratedWorkspaceSelectionHost,
      workspaceExists: workspaceSelectionExists,
    }),
    isWorkspaceSelectionLoaded,
    isWaitingForHost: bootstrapState.isWaitingForHost,
    isWaitingForSetup: bootstrapState.isWaitingForSetup,
    startProjects: hasGivenUpOnProjects ? "other" : startProjects,
  });

  const splash = <StartupSplashScreen bootstrapState={isDesktop ? bootstrapState : undefined} />;
  if (startupRoute.kind === "redirect") {
    // The loading screen stays up until the target route paints; a redirect alone renders nothing.
    return (
      <>
        {splash}
        <Redirect href={startupRoute.href} />
      </>
    );
  }

  return splash;
}
