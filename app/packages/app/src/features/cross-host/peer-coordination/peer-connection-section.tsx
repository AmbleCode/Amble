import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/contexts/toast-context";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useHostRuntimeConnectionStatuses, useHosts } from "@/runtime/host-runtime";
import { settingsStyles } from "@/styles/settings";
import type { PeerAuditRow, PeerConnectionRow } from "./types";
import { usePeerConnections } from "./use-peer-connection";

const AUDIT_LIMIT = 20;
const NO_POLICY_HOSTS: readonly string[] = [];

interface DeviceEntry {
  serverId: string;
  name: string;
  online: boolean;
  connection?: PeerConnectionRow;
}

/**
 * Peer coordination settings. There is no invite: connecting opens a pending
 * request on both computers, each computer accepts its own notification, and
 * either side can disconnect from the device list. The feature is off by
 * default and every connection is host-level.
 */
export function PeerConnectionSection({
  serverId,
  flush = false,
  title,
  renderActions,
  policyEligibleServerIds = NO_POLICY_HOSTS,
}: {
  serverId: string;
  /**
   * Render without the section's trailing bottom margin. Used when this section
   * is the last child of a bordered card, so the card's own border closes the
   * block instead of an empty strip (the orchestration settings card).
   */
  flush?: boolean;
  title?: string;
  /** Connected policy-capable hosts do not require bilateral peer records. */
  policyEligibleServerIds?: readonly string[];
  /** Task actions use the same approved peer connections as this device list. */
  renderActions?: (
    connectedServerIds: readonly string[],
    refreshEligible: () => Promise<readonly string[] | null>,
  ) => ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const toast = useToast();
  const { config, patchConfig } = useDaemonConfig(serverId);
  const { open, accept, decline, remove, list, listAudit } = usePeerConnections();
  const hosts = useHosts();
  const otherHosts = useMemo(
    () => hosts.filter((host) => host.serverId !== serverId),
    [hosts, serverId],
  );
  const statuses = useHostRuntimeConnectionStatuses(
    useMemo(() => otherHosts.map((host) => host.serverId), [otherHosts]),
  );

  const [connections, setConnections] = useState<PeerConnectionRow[]>([]);
  const [eligibleIds, setEligibleIds] = useState<readonly string[]>([]);
  const [audit, setAudit] = useState<PeerAuditRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const announced = useRef(new Set<string>());
  const enabled = config?.features?.peerCoordination === true;
  const latestRef = useRef({ enabled, statuses });
  latestRef.current = { enabled, statuses };
  const policyEligibleRef = useRef(policyEligibleServerIds);
  policyEligibleRef.current = policyEligibleServerIds;
  const refreshSequence = useRef(0);
  const localName = useMemo(
    () => hosts.find((host) => host.serverId === serverId)?.label ?? serverId,
    [hosts, serverId],
  );

  const refresh = useCallback(async (): Promise<readonly string[] | null> => {
    const sequence = ++refreshSequence.current;
    if (!latestRef.current.enabled) return policyEligibleRef.current;
    const [connectionResult, auditResult] = await Promise.all([
      list(serverId),
      listAudit(serverId, { limit: AUDIT_LIMIT }),
    ]);
    if (!connectionResult.ok) {
      if (sequence !== refreshSequence.current || !latestRef.current.enabled) return null;
      setConnections([]);
      setEligibleIds([]);
      setError(
        t(
          connectionResult.error === "offline"
            ? "settings.host.peerConsent.offline"
            : "settings.host.peerConsent.failed",
        ),
      );
      return policyEligibleRef.current;
    }
    if (sequence !== refreshSequence.current || !latestRef.current.enabled) return null;
    const candidates = connectionResult.value
      .filter((connection) => connection.state === "connected")
      .map((connection) => connection.peerServerId)
      .filter((peerServerId) => latestRef.current.statuses.get(peerServerId) === "online");
    const reciprocal = await Promise.all(
      candidates.map(async (peerServerId) => {
        const peer = await list(peerServerId);
        return peer.ok &&
          peer.value.some(
            (connection) =>
              connection.peerServerId === serverId && connection.state === "connected",
          )
          ? peerServerId
          : null;
      }),
    );
    if (sequence !== refreshSequence.current || !latestRef.current.enabled) return null;
    const eligible = reciprocal.filter((id): id is string => id !== null);
    setError(null);
    setConnections(connectionResult.value);
    setEligibleIds(eligible);
    if (auditResult.ok) setAudit(auditResult.value);
    return [...new Set([...eligible, ...policyEligibleRef.current])];
  }, [list, listAudit, serverId, t]);

  useEffect(() => {
    if (!enabled) {
      refreshSequence.current += 1;
      setConnections([]);
      setEligibleIds([]);
      setAudit([]);
      announced.current.clear();
      return;
    }
    void refresh();
    return () => {
      refreshSequence.current += 1;
    };
  }, [enabled, refresh]);

  const acceptConnection = useCallback(
    async (peerServerId: string) => {
      setBusy(true);
      try {
        const result = await accept(serverId, peerServerId);
        if (!result.ok || !result.value.accepted) {
          setError(t("settings.host.peerConsent.acceptFailed"));
          return;
        }
        setError(null);
        toast.show(t("settings.host.peerConsent.acceptedTitle"), { variant: "success" });
        await refresh();
      } finally {
        setBusy(false);
      }
    },
    [accept, refresh, serverId, t, toast],
  );

  const declineConnection = useCallback(
    async (peerServerId: string) => {
      setBusy(true);
      try {
        await decline(serverId, peerServerId);
        await decline(peerServerId, serverId).catch(() => undefined);
        setError(null);
        toast.show(t("settings.host.peerConsent.declined"));
        await refresh();
      } finally {
        setBusy(false);
      }
    },
    [decline, refresh, serverId, t, toast],
  );

  useEffect(() => {
    if (!enabled) return;
    for (const connection of connections) {
      if (connection.state !== "pending") continue;
      if (announced.current.has(connection.peerServerId)) continue;
      announced.current.add(connection.peerServerId);
      const name = connection.displayName ?? connection.peerServerId;
      toast.show(
        <View style={styles.toastBody}>
          <Text style={styles.toastTitle}>
            {t("settings.host.peerConsent.requestToastTitle", { host: name })}
          </Text>
          <Text style={styles.toastHint}>{t("settings.host.peerConsent.warning")}</Text>
          <View style={styles.toastActions}>
            <Button
              variant="default"
              size="sm"
              disabled={busy}
              onPress={() => void acceptConnection(connection.peerServerId)}
              testID={`peer-connection-toast-accept-${connection.peerServerId}`}
            >
              {t("settings.host.peerConsent.accept")}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={busy}
              onPress={() => void declineConnection(connection.peerServerId)}
              testID={`peer-connection-toast-decline-${connection.peerServerId}`}
            >
              {t("settings.host.peerConsent.decline")}
            </Button>
          </View>
        </View>,
        { variant: "warning", durationMs: null, testID: "peer-connection-request-toast" },
      );
    }
  }, [acceptConnection, busy, connections, declineConnection, enabled, t, toast]);

  const handleEnabledChange = useCallback(
    async (next: boolean) => {
      setBusy(true);
      try {
        await patchConfig({ features: { peerCoordination: next } });
        setError(null);
      } catch {
        setError(t("settings.host.peerConsent.saveFailed"));
      } finally {
        setBusy(false);
      }
    },
    [patchConfig, t],
  );

  const handleConnect = useCallback(
    async (device: DeviceEntry) => {
      setBusy(true);
      try {
        const remote = await open(device.serverId, {
          peerServerId: serverId,
          displayName: localName,
        });
        if (!remote.ok) {
          setError(t("settings.host.peerConsent.connectFailed", { host: device.name }));
          return;
        }
        const local = await open(serverId, {
          peerServerId: device.serverId,
          displayName: device.name,
        });
        if (!local.ok) {
          await decline(device.serverId, serverId).catch(() => undefined);
          setError(t("settings.host.peerConsent.failed"));
          return;
        }
        setError(null);
        announced.current.add(device.serverId);
        toast.show(t("settings.host.peerConsent.acceptedBody", { host: device.name }));
        await refresh();
      } finally {
        setBusy(false);
      }
    },
    [decline, localName, open, refresh, serverId, t, toast],
  );

  const handleRemove = useCallback(
    async (device: DeviceEntry) => {
      setBusy(true);
      try {
        await remove(serverId, device.serverId);
        await remove(device.serverId, serverId).catch(() => undefined);
        announced.current.delete(device.serverId);
        setError(null);
        toast.show(t("settings.host.peerConsent.removedTitle"));
        await refresh();
      } finally {
        setBusy(false);
      }
    },
    [refresh, remove, serverId, t, toast],
  );

  const devices = useMemo(() => {
    const entries = new Map<string, DeviceEntry>();
    for (const host of otherHosts) {
      entries.set(host.serverId, {
        serverId: host.serverId,
        name: host.label,
        online: statuses.get(host.serverId) === "online",
      });
    }
    for (const connection of connections) {
      const existing = entries.get(connection.peerServerId);
      entries.set(connection.peerServerId, {
        serverId: connection.peerServerId,
        name: connection.displayName ?? existing?.name ?? connection.peerServerId,
        online: existing?.online ?? false,
        connection,
      });
    }
    return [...entries.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [connections, otherHosts, statuses]);

  return (
    <SettingsSection
      title={title ?? t("settings.host.peerConsent.sectionTitle")}
      info={
        policyEligibleServerIds.length > 0
          ? "Updated computers use their own access policy. Older computers still use mutual peer approval."
          : t("settings.host.peerConsent.sectionHint")
      }
      testID="peer-connection-section"
      flush={flush}
    >
      <View style={settingsStyles.card} testID="peer-connection-card">
        {error ? (
          <View style={settingsStyles.row} testID="peer-connection-error">
            <View style={settingsStyles.rowContent}>
              <Text style={settingsStyles.rowError}>{error}</Text>
            </View>
          </View>
        ) : null}

        <View style={settingsStyles.row}>
          <View style={settingsStyles.rowContent}>
            <Text style={settingsStyles.rowTitle}>
              {policyEligibleServerIds.length > 0
                ? "Enable legacy peer approvals"
                : t("settings.host.peerConsent.enableTitle")}
            </Text>
            <Text style={settingsStyles.rowHint}>
              {policyEligibleServerIds.length > 0
                ? "Needed only for older computers with saved peer connections."
                : t("settings.host.peerConsent.enableHint")}
            </Text>
          </View>
          <Switch
            value={enabled}
            onValueChange={(next) => void handleEnabledChange(next)}
            disabled={busy || !config}
            accessibilityLabel={
              policyEligibleServerIds.length > 0
                ? "Enable legacy peer approvals"
                : t("settings.host.peerConsent.enableTitle")
            }
            testID="peer-connection-enabled-switch"
          />
        </View>

        {renderActions?.(
          [
            ...new Set([
              ...(enabled
                ? eligibleIds.filter((peerServerId) => statuses.get(peerServerId) === "online")
                : []),
              ...policyEligibleServerIds,
            ]),
          ],
          refresh,
        )}
        {enabled ? (
          <>
            <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
              <View style={settingsStyles.rowContent}>
                <Text style={settingsStyles.rowTitle}>
                  {t("settings.host.peerConsent.devicesTitle")}
                </Text>
                <Text style={settingsStyles.rowError}>
                  {t("settings.host.peerConsent.warning")}
                </Text>
              </View>
            </View>
            {devices.length === 0 ? (
              <View
                style={[settingsStyles.row, settingsStyles.rowBorder]}
                testID="peer-connection-devices-empty"
              >
                <Text style={settingsStyles.rowHint}>
                  {t("settings.host.peerConsent.devicesEmpty")}
                </Text>
              </View>
            ) : (
              devices.map((device) => (
                <DeviceRow
                  key={device.serverId}
                  device={device}
                  approved={eligibleIds.includes(device.serverId)}
                  busy={busy}
                  onConnect={handleConnect}
                  onAccept={acceptConnection}
                  onDecline={declineConnection}
                  onRemove={handleRemove}
                />
              ))
            )}

            <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
              <View style={settingsStyles.rowContent}>
                <Text style={settingsStyles.rowTitle}>
                  {t("settings.host.peerConsent.auditTitle")}
                </Text>
              </View>
              <Button
                variant="ghost"
                size="sm"
                onPress={() => void refresh()}
                disabled={busy}
                testID="peer-connection-audit-refresh"
              >
                {t("settings.host.peerConsent.auditRefresh")}
              </Button>
            </View>
            {audit.length === 0 ? (
              <View
                style={[settingsStyles.row, settingsStyles.rowBorder]}
                testID="peer-connection-audit-empty"
              >
                <Text style={settingsStyles.rowHint}>
                  {t("settings.host.peerConsent.auditEmpty")}
                </Text>
              </View>
            ) : (
              audit.map((row) => (
                <View
                  key={`${row.ts}-${row.event}-${row.peerServerId}`}
                  style={[settingsStyles.row, settingsStyles.rowBorder]}
                >
                  <View style={settingsStyles.rowContent}>
                    <Text style={settingsStyles.rowTitle} numberOfLines={1}>
                      {row.event}
                    </Text>
                    <Text style={settingsStyles.rowHint} numberOfLines={1}>
                      {row.peerServerId}
                    </Text>
                  </View>
                </View>
              ))
            )}
          </>
        ) : null}
      </View>
    </SettingsSection>
  );
}

function DeviceRow({
  device,
  approved,
  busy,
  onConnect,
  onAccept,
  onDecline,
  onRemove,
}: {
  device: DeviceEntry;
  approved: boolean;
  busy: boolean;
  onConnect: (device: DeviceEntry) => Promise<void>;
  onAccept: (peerServerId: string) => Promise<void>;
  onDecline: (peerServerId: string) => Promise<void>;
  onRemove: (device: DeviceEntry) => Promise<void>;
}): ReactElement {
  const { t } = useTranslation();
  const connection = device.connection;
  const state = connection?.state;

  return (
    <View
      style={[settingsStyles.row, settingsStyles.rowBorder]}
      testID={`peer-connection-device-${device.serverId}`}
    >
      <View style={settingsStyles.rowContent}>
        <Text style={settingsStyles.rowTitle} numberOfLines={1}>
          {device.name}
        </Text>
        <Text style={device.online ? settingsStyles.rowHint : settingsStyles.rowError}>
          {state === "connected" && !device.online
            ? t("settings.host.modelOrchestration.crossHost.statusOffline")
            : state === "connected" && approved
              ? t("settings.host.peerConsent.statusConnected")
              : state === "pending"
                ? t("settings.host.peerConsent.statusPending")
                : device.online
                  ? t("settings.host.modelOrchestration.crossHost.statusOnline")
                  : t("settings.host.modelOrchestration.crossHost.statusOffline")}
        </Text>
      </View>
      {state === "pending" ? (
        <View style={styles.actions}>
          <Button
            variant="default"
            size="sm"
            disabled={busy}
            onPress={() => void onAccept(device.serverId)}
            testID={`peer-connection-accept-${device.serverId}`}
          >
            {t("settings.host.peerConsent.accept")}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={busy}
            onPress={() => void onDecline(device.serverId)}
            testID={`peer-connection-decline-${device.serverId}`}
          >
            {t("settings.host.peerConsent.decline")}
          </Button>
        </View>
      ) : state === "connected" ? (
        <Button
          variant="destructive"
          size="sm"
          disabled={busy}
          onPress={() => void onRemove(device)}
          testID={`peer-connection-remove-${device.serverId}`}
        >
          {t("settings.host.peerConsent.remove")}
        </Button>
      ) : (
        <Button
          variant="default"
          size="sm"
          disabled={busy || !device.online}
          onPress={() => void onConnect(device)}
          testID={`peer-connection-connect-${device.serverId}`}
        >
          {t("settings.host.peerConsent.connect")}
        </Button>
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  toastBody: {
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[1],
    maxWidth: 420,
  },
  toastTitle: {
    color: theme.colors.foreground,
    fontWeight: theme.fontWeight.semibold,
  },
  toastHint: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: 20,
  },
  toastActions: {
    flexDirection: "row",
    gap: theme.spacing[2],
  },
}));
