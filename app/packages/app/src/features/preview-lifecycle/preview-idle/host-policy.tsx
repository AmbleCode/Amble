import { useCallback, useEffect, useRef, useSyncExternalStore, type ComponentProps } from "react";
import type { PreviewIdleSettings } from "@getpaseo/protocol/preview-idle";
import { useHostRuntimeSnapshot, type HostRuntimeSnapshot } from "@/runtime/host-runtime";
import { IdlePreview } from "./idle-preview";
import { resolvePreviewInactivityPolicy, type PreviewInactivityPolicy } from "./route-policy";
import { useDaemonConfig } from "@/hooks/use-daemon-config";

/** Keep root-owned tab clocks current through the existing host config replica. */
export function HostPreviewIdleSettingsObserver({
  serverId,
  onChange,
}: {
  serverId: string;
  onChange(serverId: string, settings: PreviewIdleSettings | undefined): void;
}) {
  const { config } = useDaemonConfig(serverId);
  useEffect(
    () => onChange(serverId, config?.previewIdle),
    [serverId, config?.previewIdle, onChange],
  );
  return null;
}

type PreviewInactivityClient = Pick<
  NonNullable<HostRuntimeSnapshot["client"]>,
  "isConnected" | "getConnectionRoute" | "getConnectionState" | "subscribeConnectionStatus"
>;

/** The admitted client supplies route facts; configured connection labels are not facts. */
export function useClientPreviewInactivityRoute(
  identity: string,
  client: PreviewInactivityClient | null,
) {
  const subscribe = useCallback(
    (changed: () => void) => client?.subscribeConnectionStatus(changed) ?? (() => {}),
    [client],
  );
  const snapshot = useCallback(
    () => client?.getConnectionState().status ?? "disconnected",
    [client],
  );
  useSyncExternalStore(subscribe, snapshot, snapshot);
  const previous = useRef<PreviewInactivityPolicy | undefined>(undefined);
  const route = client?.isConnected ? client.getConnectionRoute() : undefined;
  let establishedRoute: "local" | "relay" | null = null;
  if (route) establishedRoute = route.type === "relay" ? "relay" : "local";
  const policy = resolvePreviewInactivityPolicy(
    {
      ownerIdentity: identity,
      establishedRoute,
    },
    previous.current,
  );
  previous.current = policy;
  return policy.confirmedRoute ?? undefined;
}

/** Composition through the existing host owner, with no new runtime/service registry. */
export function HostIdlePreview({
  serverId,
  identity,
  ...props
}: Omit<ComponentProps<typeof IdlePreview>, "inactivityRoute"> & { serverId: string }) {
  const snapshot = useHostRuntimeSnapshot(serverId);
  const { config } = useDaemonConfig(serverId);
  const route = useClientPreviewInactivityRoute(
    `${serverId}:${identity}`,
    snapshot?.client ?? null,
  );
  return (
    <IdlePreview
      {...props}
      identity={identity}
      inactivityRoute={route}
      idleSettings={config?.previewIdle}
    />
  );
}
