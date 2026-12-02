import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { Switch } from "@/components/ui/switch";
import { getClientPreviewBridge } from "@/features/mobile-viewer/client-preview";
import { getDesktopHost } from "@/desktop/host";
import type { DesktopHostBridge } from "@/desktop/host";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { settingsStyles } from "@/styles/settings";

interface Viewer {
  id: string;
  label: string;
  desktopAccess: boolean;
}
type OwnerManagement = NonNullable<DesktopHostBridge["remoteOwner"]>["manageHost"];

export function ViewerDesktopGrants({
  serverId,
  remote = false,
  inline = false,
  manageHost,
}: {
  serverId: string;
  remote?: boolean;
  inline?: boolean;
  manageHost?: OwnerManagement;
}) {
  return (
    <ViewerDesktopGrantsForHost
      key={`${serverId}:${remote}`}
      serverId={serverId}
      remote={remote}
      inline={inline}
      manageHost={manageHost}
    />
  );
}

function ViewerDesktopGrantsForHost({
  serverId,
  remote,
  inline,
  manageHost,
}: {
  serverId: string;
  remote: boolean;
  inline: boolean;
  manageHost?: OwnerManagement;
}) {
  const supported = useHostFeature(serverId, "hostRemoteAccessPolicy");
  const visible = usePanelVisible();
  const connected = useHostRuntimeIsConnected(serverId);
  const canManage = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const [viewers, setViewers] = useState<Viewer[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const generation = useRef(0);
  const ready = visible && connected && supported && canManage;

  const load = useCallback(
    async (revision: number) => {
      if (!ready) return;
      setLoading(true);
      setError(null);
      try {
        if (remote) {
          const manage = manageHost ?? getDesktopHost()?.remoteOwner?.manageHost;
          if (!manage) throw new Error("Unavailable");
          const result = await manage({ serverId, action: "list" });
          if (result.action !== "list") throw new Error("Unavailable");
          if (generation.current === revision)
            setViewers(
              result.users.map((user) => ({
                id: user.id,
                label: user.label,
                desktopAccess: user.desktopAccess === true,
              })),
            );
        } else {
          const preview = getClientPreviewBridge();
          if (!preview?.desktopAccess) throw new Error("Unavailable");
          const result = await preview.hostState();
          if (generation.current === revision)
            setViewers(
              result.devices.map((device) => ({
                id: device.id,
                label: device.label,
                desktopAccess: device.desktopAccess === true,
              })),
            );
        }
      } catch (failure) {
        if (generation.current === revision)
          setError(
            failure instanceof Error && failure.message.includes("OWNER_ACCOUNT_DENIED")
              ? "This connection can't manage viewer desktop access. Use a Full Access connection. (OWNER_ACCOUNT_DENIED)"
              : "Viewer desktop grants could not be loaded. Reconnect and try again.",
          );
      } finally {
        if (generation.current === revision) setLoading(false);
      }
    },
    [ready, remote, serverId, manageHost],
  );

  useEffect(() => {
    const revision = ++generation.current;
    setViewers([]);
    setBusy(null);
    if (ready) void load(revision);
    return () => {
      generation.current = revision + 1;
    };
  }, [load, ready]);

  const save = useCallback(
    async (viewer: Viewer, enabled: boolean) => {
      if (!ready || busy) return;
      const revision = generation.current;
      setBusy(viewer.id);
      setError(null);
      try {
        if (remote) {
          const manage = manageHost ?? getDesktopHost()?.remoteOwner?.manageHost;
          if (!manage) throw new Error("Unavailable");
          const result = await manage({
            serverId,
            action: "desktop-access",
            principalId: viewer.id,
            enabled,
          });
          if (result.action !== "desktop-access" || !result.ok) throw new Error("Denied");
        } else {
          const result = await getClientPreviewBridge()?.desktopAccess?.({
            deviceId: viewer.id,
            enabled,
          });
          if (!result?.ok) throw new Error("Denied");
        }
        if (generation.current === revision)
          setViewers((current) =>
            current.map((entry) =>
              entry.id === viewer.id ? { ...entry, desktopAccess: enabled } : entry,
            ),
          );
      } catch {
        if (generation.current === revision)
          setError(`Could not change desktop access for ${viewer.label}. Try again.`);
      } finally {
        if (generation.current === revision) setBusy(null);
      }
    },
    [busy, ready, remote, serverId, manageHost],
  );

  if (!supported) return null;
  const rows = (
    <View style={inline ? undefined : settingsStyles.card}>
      {!inline ? (
        <View style={settingsStyles.row}>
          <Text style={settingsStyles.rowHint}>
            Allow a paired viewer to control this computer&apos;s whole desktop. Sharing an app
            alone does not grant desktop access. The computer&apos;s remote access policy must also
            allow the Viewer role.
          </Text>
        </View>
      ) : null}
      <ViewerGrantEntries
        connected={connected}
        canManage={canManage}
        loading={loading}
        viewers={viewers}
        error={error}
        busy={busy}
        save={save}
      />
      {error ? (
        <View style={settingsStyles.row}>
          <Text style={settingsStyles.rowError} testID="viewer-desktop-grant-error">
            {error}
          </Text>
        </View>
      ) : null}
    </View>
  );
  if (inline) return <View testID="viewer-desktop-grants">{rows}</View>;
  return (
    <SettingsSection
      title="Viewer desktop grants"
      info="Separate from shared-app access"
      testID="viewer-desktop-grants"
    >
      {rows}
    </SettingsSection>
  );
}

interface ViewerGrantEntriesProps {
  connected: boolean;
  canManage: boolean;
  loading: boolean;
  viewers: Viewer[];
  error: string | null;
  busy: string | null;
  save(viewer: Viewer, enabled: boolean): Promise<void>;
}

function ViewerGrantEntries({
  connected,
  canManage,
  loading,
  viewers,
  error,
  busy,
  save,
}: ViewerGrantEntriesProps) {
  let hint: string | null = null;
  if (!connected) hint = "This computer is offline. Reconnect to manage viewer desktop access.";
  else if (!canManage) hint = "Only this computer's authenticated owner can grant desktop access.";
  else if (loading) hint = "Loading viewer devices…";
  else if (viewers.length === 0 && !error) hint = "No paired viewer devices yet.";
  if (hint)
    return (
      <View style={settingsStyles.row}>
        <Text style={settingsStyles.rowHint}>{hint}</Text>
      </View>
    );
  return viewers.map((viewer) => (
    <ViewerDesktopGrantRow key={viewer.id} viewer={viewer} busy={busy} save={save} />
  ));
}

function ViewerDesktopGrantRow({
  viewer,
  busy,
  save,
}: Pick<ViewerGrantEntriesProps, "busy" | "save"> & { viewer: Viewer }) {
  const toggle = useCallback(
    (enabled: boolean) => {
      void save(viewer, enabled);
    },
    [save, viewer],
  );
  return (
    <View
      style={[settingsStyles.row, settingsStyles.rowBorder]}
      testID={`viewer-desktop-grant-${viewer.id}`}
    >
      <View style={settingsStyles.rowContent}>
        <Text style={settingsStyles.rowTitle}>{viewer.label}</Text>
        <Text style={settingsStyles.rowHint}>
          {viewer.desktopAccess ? "Desktop access granted" : "Viewer"}
        </Text>
      </View>
      <Switch
        value={viewer.desktopAccess}
        disabled={busy !== null}
        accessibilityLabel={`Allow remote desktop for ${viewer.label}`}
        onValueChange={toggle}
      />
    </View>
  );
}
