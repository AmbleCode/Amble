import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import AppWindow from "lucide-react-native/icons/app-window";
import ArrowUp from "lucide-react-native/icons/arrow-up";
import Lock from "lucide-react-native/icons/lock";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import WifiOff from "lucide-react-native/icons/wifi-off";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { SettingsSection, SettingsCard } from "@/components/settings";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { mutedIconColorMapping } from "@/components/ui/icon-color";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { settingsStyles } from "@/styles/settings";
import { ICON_SIZE } from "@/styles/theme";
import { confirmDialog } from "@/utils/confirm-dialog";
import { AppAccessList, OtherAppAccess } from "./app-access-list";
import { groupAppAccess, type AppAccessState } from "./app-access-model";

const ThemedAppWindow = withUnistyles(AppWindow);
const ThemedArrowUp = withUnistyles(ArrowUp);
const ThemedLock = withUnistyles(Lock);
const ThemedWifiOff = withUnistyles(WifiOff);
const ThemedSpinner = withUnistyles(LoadingSpinner);

type Gate = "offline" | "denied" | "outdated";

const GATES = {
  offline: {
    Icon: ThemedWifiOff,
    message: "This computer is offline. Reconnect to manage its apps.",
  },
  denied: { Icon: ThemedLock, message: "Only people with Full Access can manage app access." },
  outdated: {
    Icon: ThemedArrowUp,
    message:
      "Update this computer to invite app viewers remotely. Existing app grants still apply.",
  },
} as const;

/** A connection problem is named before authority, which an offline session cannot know. */
function resolveGate(connected: boolean, allowed: boolean, supported: boolean): Gate | null {
  if (!connected) return "offline";
  if (!allowed) return "denied";
  return supported ? null : "outdated";
}

/** Remote app-only grants use this exact host's existing authenticated session. */
export function RemoteAppAccessSection({ serverId }: { serverId: string }) {
  return <RemoteAppAccessForHost key={serverId} serverId={serverId} />;
}

function RemoteAppAccessForHost({ serverId }: { serverId: string }) {
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const visible = usePanelVisible();
  const allowed = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("access.manage") === true,
  );
  const supported = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.previewAccessManagement === true,
  );
  const [snapshot, setSnapshot] = useState<AppAccessState | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const generation = useRef(0);
  const lock = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    const current = ++generation.current;
    let cancelled = false;
    if (!visible || !connected || !allowed || !supported || !client) {
      setSnapshot(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    void client.getPreviewAccessState().then(
      (state) => {
        if (cancelled || current !== generation.current) return undefined;
        setSnapshot(state);
        setLoading(false);
        return undefined;
      },
      () => {
        if (cancelled || current !== generation.current) return undefined;
        setError(
          "App access could not be loaded. Reconnect and refresh. (PREVIEW_ACCESS_UNAVAILABLE)",
        );
        setLoading(false);
        return undefined;
      },
    );
    return () => {
      cancelled = true;
    };
  }, [allowed, client, connected, revision, supported, visible]);

  const revoke = useCallback(
    async (deviceId: string, label: string) => {
      if (lock.current || !client || !connected || !allowed || !supported || !visible) return;
      lock.current = true;
      const current = generation.current;
      setBusy(true);
      try {
        const confirmed = await confirmDialog({
          title: "Revoke app access",
          message: `Revoke ${label}'s access to this app? Their active viewing session will end. Other grants stay in place.`,
          confirmLabel: "Revoke access",
          cancelLabel: "Cancel",
          destructive: true,
        });
        if (!confirmed || !mounted.current || current !== generation.current) return;
        await client.revokePreviewAccess({ deviceId });
        if (current === generation.current) refresh();
      } catch {
        if (current === generation.current)
          setError(
            "Access may have changed. Refresh before trying again. (PREVIEW_ACCESS_UNAVAILABLE)",
          );
      } finally {
        lock.current = false;
        if (mounted.current) setBusy(false);
      }
    },
    [allowed, client, connected, refresh, supported, visible],
  );

  const workspaces = useSessionStore((state) => state.sessions[serverId]?.workspaces);

  const groups = useMemo(
    () => (snapshot ? groupAppAccess(snapshot, workspaces) : null),
    [snapshot, workspaces],
  );
  const gate = resolveGate(connected, allowed, supported);

  const refreshButton = (
    <Button
      variant="ghost"
      size="sm"
      leftIcon={RefreshCw}
      onPress={refresh}
      disabled={busy || loading}
      loading={loading}
      accessibilityLabel="Refresh apps and devices"
      testID="remote-app-access-refresh"
    >
      {loading ? "Refreshing…" : "Refresh"}
    </Button>
  );

  return (
    <SettingsSection
      title="App access"
      info="Viewer invitations share one app. They do not grant source, agents, terminals or desktop control."
      trailing={gate ? undefined : refreshButton}
      testID="remote-app-access"
    >
      {gate ? (
        <GateCard gate={gate} />
      ) : (
        <>
          {error ? (
            <Alert variant="error" description={error} testID="remote-app-access-error">
              <Button variant="outline" size="sm" onPress={refresh} disabled={busy || loading}>
                Try again
              </Button>
            </Alert>
          ) : null}
          {loading && !snapshot ? <LoadingCard /> : null}
          {groups ? (
            <>
              <View style={styles.projects} testID="remote-app-access-apps">
                <AppAccessList serverId={serverId} groups={groups} busy={busy} onRevoke={revoke} />
                {groups.projects.length === 0 ? <EmptyApps /> : null}
              </View>
              <OtherAppAccess devices={groups.otherDevices} busy={busy} onRevoke={revoke} />
            </>
          ) : null}
        </>
      )}
    </SettingsSection>
  );
}

function GateCard({ gate }: { gate: Gate }) {
  const { Icon, message } = GATES[gate];
  return (
    <SettingsCard>
      <View style={styles.stateRow} testID="remote-app-access-unavailable">
        <View aria-hidden>
          <Icon size={ICON_SIZE.md} uniProps={mutedIconColorMapping} />
        </View>
        <Text style={styles.stateText}>{message}</Text>
      </View>
    </SettingsCard>
  );
}

function LoadingCard() {
  return (
    <SettingsCard>
      <View style={styles.stateRow} testID="remote-app-access-loading">
        <ThemedSpinner size={ICON_SIZE.sm} uniProps={mutedIconColorMapping} />
        <Text style={styles.stateText}>Loading apps and devices…</Text>
      </View>
    </SettingsCard>
  );
}

function EmptyApps() {
  return (
    <SettingsCard>
      <View style={styles.emptyState} testID="remote-app-access-empty-apps">
        <View aria-hidden>
          <ThemedAppWindow size={ICON_SIZE.lg} uniProps={mutedIconColorMapping} />
        </View>
        <Text style={settingsStyles.rowTitle}>No apps to share yet</Text>
        <Text style={styles.emptyHint}>
          Apps appear here once a workspace on this computer has one prepared for viewing.
        </Text>
      </View>
    </SettingsCard>
  );
}

const styles = StyleSheet.create((theme) => ({
  projects: { gap: theme.spacing[3] },
  stateRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[4],
  },
  stateText: {
    flex: 1,
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
  },
  emptyState: {
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[8],
  },
  emptyHint: {
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
    textAlign: "center",
  },
}));
