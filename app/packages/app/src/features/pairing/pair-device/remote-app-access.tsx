import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { RefreshCw } from "lucide-react-native";
import { StyleSheet } from "react-native-unistyles";
import { SettingsSection, SettingsRow, SettingsCard } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore, type WorkspaceDescriptor } from "@/stores/session-store";
import { settingsStyles } from "@/styles/settings";
import { confirmDialog } from "@/utils/confirm-dialog";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { ShareAppButton } from "./share-app";

type AccessState = Awaited<ReturnType<DaemonClient["getPreviewAccessState"]>>;
type ShareTarget = AccessState["targets"][number];

/** The workspace and project a target belongs to, so duplicate app titles stay distinct. */
function shareTargetContext(target: ShareTarget, workspace: WorkspaceDescriptor | undefined) {
  if (!workspace)
    return target.scriptName === target.title ? target.workspaceId : target.scriptName;
  const workspaceName = workspace.title?.trim() || workspace.name;
  const projectName = workspace.projectCustomName?.trim() || workspace.projectDisplayName;
  const parts = [workspaceName];
  if (projectName && projectName !== workspaceName) parts.push(projectName);
  if (target.scriptName && target.scriptName !== target.title) parts.push(target.scriptName);
  return parts.filter(Boolean).join(" · ");
}

function StateRow({ children, testID }: { children: ReactNode; testID?: string }) {
  return (
    <View style={styles.stateRow} testID={testID}>
      {children}
    </View>
  );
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
  const [snapshot, setSnapshot] = useState<AccessState | null>(null);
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

  let unavailable: string | null = null;
  if (!connected) unavailable = "This computer is offline. Reconnect to manage its apps.";
  else if (!allowed) unavailable = "Only people with Full Access can manage app access.";
  else if (!supported)
    unavailable =
      "Update this computer to invite app viewers remotely. Existing app grants still apply.";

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
      trailing={unavailable ? undefined : refreshButton}
      testID="remote-app-access"
    >
      {unavailable ? (
        <SettingsCard>
          <StateRow testID="remote-app-access-unavailable">
            <Text style={settingsStyles.rowHint}>{unavailable}</Text>
          </StateRow>
        </SettingsCard>
      ) : (
        <>
          {error ? (
            <SettingsCard>
              <StateRow testID="remote-app-access-error">
                <Text accessibilityRole="alert" style={settingsStyles.rowError}>
                  {error}
                </Text>
              </StateRow>
            </SettingsCard>
          ) : null}
          {loading && !snapshot ? (
            <SettingsCard>
              <StateRow testID="remote-app-access-loading">
                <Text style={settingsStyles.rowHint}>Loading apps and devices…</Text>
              </StateRow>
            </SettingsCard>
          ) : null}
          {snapshot ? (
            <>
              <SettingsCard testID="remote-app-access-apps">
                {snapshot.targets.map((target) => {
                  const context = shareTargetContext(target, workspaces?.get(target.workspaceId));
                  return (
                    <SettingsRow
                      key={`${target.workspaceId}\u0000${target.scriptName}`}
                      label={target.title}
                      hint={context || undefined}
                      testID={`remote-app-access-app-${target.workspaceId}-${target.scriptName}`}
                    >
                      <ShareAppButton
                        serverId={serverId}
                        workspaceId={target.workspaceId}
                        scriptName={target.scriptName}
                        label="Share"
                        accessibilityLabel={`Share ${target.title}${context ? `, ${context}` : ""}`}
                        compact
                      />
                    </SettingsRow>
                  );
                })}
                {snapshot.targets.length === 0 ? (
                  <StateRow testID="remote-app-access-empty-apps">
                    <Text style={settingsStyles.rowHint}>
                      No prepared apps are available to share.
                    </Text>
                  </StateRow>
                ) : null}
              </SettingsCard>
              <SettingsCard testID="remote-app-access-devices">
                <SettingsRow
                  label="Devices with app access"
                  hint={
                    snapshot.devices.length === 0
                      ? "No devices have app access."
                      : `${snapshot.devices.length} ${
                          snapshot.devices.length === 1 ? "app access grant" : "app access grants"
                        }`
                  }
                />
                {snapshot.devices.map((device) => (
                  <RemoteAppDevice key={device.id} device={device} busy={busy} onRevoke={revoke} />
                ))}
              </SettingsCard>
            </>
          ) : null}
        </>
      )}
    </SettingsSection>
  );
}

function RemoteAppDevice({
  device,
  busy,
  onRevoke,
}: {
  device: AccessState["devices"][number];
  busy: boolean;
  onRevoke(id: string, label: string): Promise<void>;
}) {
  const revoke = useCallback(() => {
    void onRevoke(device.id, device.label);
  }, [device, onRevoke]);
  return (
    <SettingsRow label={device.label} hint={device.scriptName}>
      <Button
        variant="outline"
        onPress={revoke}
        disabled={busy}
        accessibilityLabel={`Revoke app access for ${device.label}`}
      >
        Revoke access
      </Button>
    </SettingsRow>
  );
}

const styles = StyleSheet.create((theme) => ({
  stateRow: {
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[4],
  },
}));
