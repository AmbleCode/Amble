import { useEffect } from "react";
import type { ReactNode } from "react";
import { Text, View } from "react-native";
import {
  readCachedHostPermissions,
  resolveHostPermissionsLevel,
  useHostPermissionsCache,
  type HostPermissionsLevel,
} from "@/runtime/host-permissions-cache";
import { useSessionStore } from "@/stores/session-store";
import { settingsStyles } from "@/styles/settings";
import { allowsSettingsAction, type SettingsAction } from "./settings-destinations";

/**
 * Presentation level for the selected computer. A session that has completed a
 * handshake is live (missing permissions are unknown, never the old cache). A
 * computer that is asleep, offline, or not yet reached after a restart falls
 * back to the last granted level until it expires. `undefined` permissions are
 * unknown: administration stays hidden while recovery actions remain, and the
 * host enforces the real authorization on every request.
 */
export function useHostPermissionsLevel(serverId: string | null | undefined): HostPermissionsLevel {
  const handshakeReceived = useSessionStore((state) =>
    serverId ? Boolean(state.sessions[serverId]?.serverInfo) : false,
  );
  const livePermissions = useSessionStore((state) =>
    serverId ? state.sessions[serverId]?.serverInfo?.permissions : undefined,
  );
  const cachedPermissions = useHostPermissionsCache((state) =>
    readCachedHostPermissions(state.entries, serverId, Date.now(), state.clockFloor),
  );
  const touchClock = useHostPermissionsCache((state) => state.touchClock);
  useEffect(() => {
    touchClock();
  }, [touchClock, serverId]);

  return resolveHostPermissionsLevel({ handshakeReceived, livePermissions, cachedPermissions });
}

export function useSettingsPermissions(
  serverId: string | null | undefined,
): readonly string[] | undefined {
  return useHostPermissionsLevel(serverId).permissions;
}

/** Denied destinations never mount their feature, subscriptions or write controls. */
export function SettingsAccess({
  permissions,
  action,
  children,
}: {
  permissions: readonly string[] | null | undefined;
  action: SettingsAction | null;
  children: ReactNode;
}) {
  if (action && !allowsSettingsAction(permissions, action))
    return (
      <View style={settingsStyles.section} testID="settings-access-denied">
        <Text accessibilityRole="header" style={settingsStyles.sectionHeaderTitle}>
          Not available for your access.
        </Text>
      </View>
    );
  return children;
}
