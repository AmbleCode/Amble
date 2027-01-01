// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import type { TFunction } from "i18next";
import type {
  DaemonClientsSnapshot,
  DaemonSessionSummary,
} from "@getpaseo/protocol/daemon-clients";
import type { DaemonPermission } from "@getpaseo/protocol/messages";
import type { HostDirectory, HostSummary } from "@getpaseo/protocol/hosts";
import {
  SettingsCard,
  SettingsCollapsibleRow,
  SettingsDetailRow,
  SettingsRow,
  SettingsSection,
} from "@/components/settings";
import { StatusBadge } from "@/components/ui/status-badge";
import { AccessDetails } from "@/features/pairing/pair-device/access-details";
import {
  DeviceListContext,
  type DeviceListPage,
} from "@/features/pairing/pair-device/device-list-context";
import { STATUS_DOTS, type StatusDotTone } from "@/features/pairing/pair-device/status-dot";
import { useHostRuntimeClient, useHostRuntimeSnapshot } from "@/runtime/host-runtime";
import { useSessionStore, type DaemonServerInfo } from "@/stores/session-store";
import {
  formatAppDetail,
  formatAuthMethodLabel,
  formatDeviceDetail,
  formatSessionHint,
  formatSessionTitle,
  formatTransportLabel,
} from "./device-display";
import { DaemonPasswordSheet } from "./daemon-password-sheet";
import { permissionItems } from "./permission-names";
import { useRelaySwitchSupported } from "./relay-switch-row";
import { WaysToConnectRow } from "./ways-to-connect-row";
import { useHostNetworkScope, type HostNetworkScope } from "@/features/pairing/pair-device";
import { settingsStyles } from "@/styles/settings";
import { formatConnectedDuration, summarizePermissions } from "./scope-summary";

const UPDATES_DOCS_URL = "https://www.amblecode.com/docs/updates.html";

function ScopePill({ permissions, t }: { permissions: readonly DaemonPermission[]; t: TFunction }) {
  const summary = summarizePermissions(permissions);
  let label: string;
  if (summary.kind === "full") {
    label = t("devices.scopes.fullAccess");
  } else if (summary.kind === "read_only") {
    label = t("devices.scopes.readOnly");
  } else if (!summary.count) {
    label = t("devices.scopes.none");
  } else {
    label = t("deviceList.limited");
  }
  return <StatusBadge label={label} variant="muted" size="xs" />;
}

function facts(...entries: Array<[label: string, value: string | null | undefined]>) {
  return entries.flatMap(([label, value]) => (value ? [{ label, value }] : []));
}

function formatDurationLabel(isoTimestamp: string | null | undefined, t: TFunction): string | null {
  if (!isoTimestamp) return null;
  const duration = formatConnectedDuration(isoTimestamp);
  if (!duration) return null;
  if (duration.kind === "just_now") return t("devices.time.justNow");
  if (duration.kind === "minutes") return t("devices.time.minutesAgo", { count: duration.count });
  if (duration.kind === "hours") return t("devices.time.hoursAgo", { count: duration.count });
  return t("devices.time.daysAgo", { count: duration.count });
}

/** Re-renders a row each minute so its "connected for" time stays current. */
function useMinuteTick(): void {
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTick((tick) => tick + 1), 60_000);
    return () => clearInterval(timer);
  }, []);
}

function ConnectedClientRow({
  session,
  viaHostName,
}: {
  session: DaemonSessionSummary;
  viaHostName: string | null;
}) {
  const { t } = useTranslation();
  useMinuteTick();
  const tone: StatusDotTone = session.socketCount > 0 ? "online" : "warning";
  const connectedLabel = formatDurationLabel(session.connectedAt, t);
  const trailing = useMemo(
    () => <ScopePill permissions={session.permissions} t={t} />,
    [session.permissions, t],
  );

  return (
    <SettingsCollapsibleRow
      label={formatSessionTitle(session, t)}
      leading={STATUS_DOTS[tone]}
      hint={formatSessionHint(session, viaHostName, t)}
      trailing={trailing}
      testID={`devices-client-${session.sessionId}`}
    >
      <AccessDetails
        access={permissionItems(session.permissions, t)}
        facts={facts(
          [t("devices.details.device"), formatDeviceDetail(session)],
          [t("devices.details.app"), formatAppDetail(session, t)],
          [
            t("devices.details.connection"),
            formatTransportLabel(session.transport, viaHostName, t),
          ],
          [t("devices.details.ipAddress"), session.remoteIp],
          [t("devices.details.auth"), formatAuthMethodLabel(session.authMethod, t)],
          [t("devices.details.connected"), connectedLabel],
          [
            t("devices.details.status"),
            session.socketCount === 0 ? t("devices.status.reconnecting") : null,
          ],
        )}
      />
    </SettingsCollapsibleRow>
  );
}

function InboundDaemonRow({
  daemon,
  routedSessions,
}: {
  daemon: DaemonSessionSummary;
  routedSessions: readonly DaemonSessionSummary[];
}) {
  const { t } = useTranslation();
  useMinuteTick();
  const tone: StatusDotTone = daemon.socketCount > 0 ? "online" : "warning";
  const label = daemon.name ?? t("devices.hosts.unnamed");
  const transport = formatTransportLabel(daemon.transport, null, t);
  const hintParts = [t("devices.hosts.inbound"), transport];
  if (routedSessions.length > 0) {
    hintParts.push(t("devices.hosts.routedCount", { count: routedSessions.length }));
  }
  const connectedLabel = formatDurationLabel(daemon.connectedAt, t);
  const trailing = useMemo(
    () => <ScopePill permissions={daemon.permissions} t={t} />,
    [daemon.permissions, t],
  );

  return (
    <SettingsCollapsibleRow
      label={label}
      leading={STATUS_DOTS[tone]}
      hint={hintParts.join(" · ")}
      trailing={trailing}
      testID={`devices-inbound-host-${daemon.sessionId}`}
    >
      <AccessDetails
        access={permissionItems(daemon.permissions, t)}
        facts={facts(
          [t("devices.details.ipAddress"), daemon.remoteIp],
          [t("devices.details.version"), daemon.appVersion],
          [t("devices.details.connected"), connectedLabel],
          [
            t("devices.details.status"),
            daemon.socketCount === 0 ? t("devices.status.reconnecting") : null,
          ],
        )}
      />
      {routedSessions.map((routed) => (
        <SettingsRow
          key={routed.sessionId}
          label={formatSessionTitle(routed, t)}
          hint={t("devices.hosts.routedSession")}
        >
          <ScopePill permissions={routed.permissions} t={t} />
        </SettingsRow>
      ))}
    </SettingsCollapsibleRow>
  );
}

function outboundHostTone(status: HostSummary["status"]): StatusDotTone {
  switch (status) {
    case "online":
      return "online";
    case "connecting":
      return "warning";
    case "error":
      return "error";
    case "offline":
    case "disabled":
      return "offline";
  }
}

function outboundHostStatusLabel(status: HostSummary["status"], t: TFunction): string | undefined {
  switch (status) {
    case "connecting":
      return t("devices.status.connecting");
    case "error":
      return t("devices.status.error");
    case "disabled":
      return t("devices.status.disabled");
    case "offline":
      return t("devices.status.offline");
    case "online":
      return undefined;
  }
}

function OutboundHostRow({ host }: { host: HostSummary }) {
  const { t } = useTranslation();
  useMinuteTick();
  const tone = outboundHostTone(host.status);
  const label = host.label ?? host.serverId ?? host.targetDescription;
  const hintParts = [t("devices.hosts.outbound"), host.targetDescription];
  const statusSummary = outboundHostStatusLabel(host.status, t);
  const connectedLabel = formatDurationLabel(host.connectedAt ?? host.lastOnlineAt, t);
  const trailing = useMemo(
    () =>
      host.status === "online" && host.permissions ? (
        <ScopePill permissions={host.permissions} t={t} />
      ) : undefined,
    [host.permissions, host.status, t],
  );

  return (
    <SettingsCollapsibleRow
      label={label}
      leading={STATUS_DOTS[tone]}
      hint={hintParts.join(" · ")}
      hintStatus={host.status === "error" ? "error" : undefined}
      summary={statusSummary}
      trailing={trailing}
      testID={`devices-outbound-host-${host.registrationId}`}
    >
      <AccessDetails
        access={host.permissions ? permissionItems(host.permissions, t) : undefined}
        facts={facts(
          [t("devices.details.version"), host.version],
          [
            host.status === "online"
              ? t("devices.details.connected")
              : t("devices.details.lastSeen"),
            connectedLabel,
          ],
        )}
      />
      {host.error ? (
        <SettingsRow label={t("devices.details.error")}>
          <Text style={styles.nestedError}>{host.error.message}</Text>
        </SettingsRow>
      ) : null}
    </SettingsCollapsibleRow>
  );
}

type ConnectedClientsLoadState =
  | { status: "loading" }
  | { status: "ready"; snapshot: DaemonClientsSnapshot }
  | { status: "error"; message: string };

function useConnectedClients(serverId: string, enabled: boolean): ConnectedClientsLoadState {
  const client = useHostRuntimeClient(serverId);
  const [state, setState] = useState<ConnectedClientsLoadState>({ status: "loading" });

  useEffect(() => {
    if (!enabled || !client) {
      setState({ status: "loading" });
      return;
    }
    let active = true;
    const observation = client.observeConnectedClients();
    const apply = (snapshot: DaemonClientsSnapshot) => {
      if (active) setState({ status: "ready", snapshot });
    };
    const unsubscribe = observation.subscribe({
      snapshot: apply,
      update: (message) => {
        if (message.type === "daemon.clients.changed") {
          apply({
            sessions: message.payload.sessions,
          });
        }
      },
      error: (err) => {
        if (!active) return;
        setState({
          status: "error",
          message: err instanceof Error ? err.message : String(err),
        });
      },
    });
    void observation.ready.then(apply).catch((err: unknown) => {
      if (!active) return;
      setState({
        status: "error",
        message: err instanceof Error ? err.message : String(err),
      });
    });

    return () => {
      active = false;
      unsubscribe();
      void observation.release();
    };
  }, [client, enabled]);

  return state;
}

function useOutboundHosts(serverId: string, enabled: boolean): HostDirectory | null {
  const client = useHostRuntimeClient(serverId);
  const [directory, setDirectory] = useState<HostDirectory | null>(null);

  useEffect(() => {
    if (!enabled || !client) {
      setDirectory(null);
      return;
    }
    let active = true;
    const observation = client.observeHosts();
    const apply = (next: HostDirectory) => {
      if (active) setDirectory(next);
    };
    const unsubscribe = observation.subscribe({
      snapshot: apply,
      update: (message) => {
        if (message.type === "hosts.changed") apply(message.payload.directory);
      },
    });
    void observation.ready.then(apply).catch(() => undefined);

    return () => {
      active = false;
      unsubscribe();
      void observation.release();
    };
  }, [client, enabled]);

  return directory;
}

const EMPTY_SESSIONS: readonly DaemonSessionSummary[] = [];

function ConnectedClientsCardBody({
  isOnline,
  hasServerInfo,
  supportsConnectedClients,
  canViewClients,
  clientsState,
}: {
  isOnline: boolean;
  hasServerInfo: boolean;
  supportsConnectedClients: boolean;
  canViewClients: boolean;
  clientsState: ConnectedClientsLoadState;
}) {
  const { t } = useTranslation();
  const updateLinks = useMemo(
    () => [{ href: UPDATES_DOCS_URL, label: t("devices.tailscale.updateDocs") }],
    [t],
  );

  if (!isOnline) {
    return (
      <SettingsRow
        label={t("devices.connected.unavailable")}
        hint={t("workspace.terminal.hostDisconnected")}
      />
    );
  }
  if (hasServerInfo && !supportsConnectedClients) {
    return (
      <SettingsRow
        label={t("devices.connected.updateTitle")}
        hint={t("devices.connected.updateHint")}
        links={updateLinks}
      />
    );
  }
  if (!canViewClients) {
    return (
      <SettingsRow
        label={t("devices.connected.permissionTitle")}
        hint={t("devices.connected.permissionHint")}
      />
    );
  }
  if (clientsState.status === "loading") {
    return <SettingsRow label={t("devices.connected.loading")} />;
  }
  if (clientsState.status === "error") {
    return <SettingsRow label={t("devices.connected.errorTitle")} error={clientsState.message} />;
  }
  return null;
}

function useSessionGroups(clientsState: ConnectedClientsLoadState) {
  const sessions =
    clientsState.status === "ready" ? clientsState.snapshot.sessions : EMPTY_SESSIONS;
  const inboundDaemons = useMemo(
    () => sessions.filter((entry) => entry.servesHostLink === true),
    [sessions],
  );
  const connectedClients = useMemo(
    () => sessions.filter((entry) => !entry.servesHostLink),
    [sessions],
  );
  const hostNameBySessionId = useMemo(
    () => new Map(inboundDaemons.map((daemon) => [daemon.sessionId, daemon.name])),
    [inboundDaemons],
  );
  const routedByHostSessionId = useMemo(() => {
    const grouped = new Map<string, DaemonSessionSummary[]>();
    for (const entry of sessions) {
      if (!entry.viaSessionId) continue;
      const list = grouped.get(entry.viaSessionId);
      if (list) list.push(entry);
      else grouped.set(entry.viaSessionId, [entry]);
    }
    return grouped;
  }, [sessions]);

  return {
    sessions,
    inboundDaemons,
    connectedClients,
    hostNameBySessionId,
    routedByHostSessionId,
  };
}

function useSessionRows(hostNameBySessionId: ReadonlyMap<string, string | null>) {
  const { t } = useTranslation();
  const viaHostName = useCallback(
    (entry: DaemonSessionSummary) =>
      entry.viaSessionId ? (hostNameBySessionId.get(entry.viaSessionId) ?? null) : null,
    [hostNameBySessionId],
  );
  const renderSession = useCallback(
    (entry: DaemonSessionSummary) => (
      <ConnectedClientRow key={entry.sessionId} session={entry} viaHostName={viaHostName(entry)} />
    ),
    [viaHostName],
  );
  const describeSession = useCallback(
    (entry: DaemonSessionSummary) => {
      const connected = formatDurationLabel(entry.connectedAt, t);
      const hint = formatSessionHint(entry, viaHostName(entry), t);
      return connected ? `${hint} · ${connected}` : hint;
    },
    [t, viaHostName],
  );

  return { renderSession, describeSession };
}

/** The list as the page draws it when no pairing section manages this computer's devices. */
function ClientsOnlyList({
  status,
  clients,
  renderSession,
}: {
  status: ReactNode;
  clients: readonly DaemonSessionSummary[];
  renderSession: (session: DaemonSessionSummary) => ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <SettingsSection title={t("devices.connected.title")}>
      <SettingsCard testID="devices-connected-clients-card">
        {status}
        {status ? null : clients.map(renderSession)}
        {status || clients.length ? null : <SettingsRow label={t("devices.connected.empty")} />}
      </SettingsCard>
    </SettingsSection>
  );
}

function describePassword(t: TFunction, managedByEnv: boolean, configured: boolean) {
  if (managedByEnv) {
    return {
      summary: t("devices.access.passwordEnvSummary"),
      hint: t("devices.access.passwordEnvHint"),
    };
  }
  if (configured) {
    return {
      summary: t("devices.access.passwordSetSummary"),
      hint: t("devices.access.passwordSetHint"),
    };
  }
  return {
    summary: t("devices.access.passwordNotSetSummary"),
    hint: t("devices.access.passwordNotSetHint"),
  };
}

function DevicesAccessSection({
  serverId,
  isOnline,
  serverInfo,
  network,
}: {
  serverId: string;
  isOnline: boolean;
  serverInfo: DaemonServerInfo | null;
  /** Null unless this person can reach the computer's network settings from here. */
  network: HostNetworkScope | null;
}) {
  const { t } = useTranslation();
  const [passwordSheetMode, setPasswordSheetMode] = useState<"set" | "change" | null>(null);
  const passwordConfigured = serverInfo?.passwordConfigured === true;
  const passwordManagedByEnv = serverInfo?.passwordManagedByEnv === true;
  const handleOpenPasswordSheet = useCallback(() => {
    setPasswordSheetMode(passwordConfigured ? "change" : "set");
  }, [passwordConfigured]);
  const handleClosePasswordSheet = useCallback(() => {
    setPasswordSheetMode(null);
  }, []);

  // COMPAT(daemonPasswordManagement): added in v0.19.x, remove gate after 2027-06-15.
  const supportsPasswordManagement = serverInfo?.features?.daemonPasswordManagement === true;
  const canManagePassword =
    !serverInfo?.permissions ||
    (serverInfo.permissions.includes("daemon.manage") &&
      serverInfo.permissions.includes("access.manage"));

  const showPassword = isOnline && supportsPasswordManagement && canManagePassword;
  const relaySwitch = useRelaySwitchSupported(serverId) && isOnline;
  if (!showPassword && !relaySwitch && !network) {
    return null;
  }

  const password = describePassword(t, passwordManagedByEnv, passwordConfigured);

  return (
    <>
      <SettingsSection title={t("devices.access.title")}>
        <SettingsCard testID="devices-access-card">
          {showPassword ? (
            <SettingsDetailRow
              label={t("devices.access.passwordLabel")}
              summary={password.summary}
              hint={password.hint}
              disabled={passwordManagedByEnv}
              onPress={handleOpenPasswordSheet}
              testID="devices-password-row"
            />
          ) : null}
          {relaySwitch || network ? (
            <View style={showPassword ? settingsStyles.rowBorder : undefined}>
              <WaysToConnectRow serverId={serverId} network={network} relaySwitch={relaySwitch} />
            </View>
          ) : null}
        </SettingsCard>
      </SettingsSection>
      <DaemonPasswordSheet
        serverId={serverId}
        visible={passwordSheetMode !== null}
        initialMode={passwordSheetMode ?? "set"}
        onClose={handleClosePasswordSheet}
      />
    </>
  );
}

/** Only someone who administers the computer looks for its network settings. */
function AdministeredAccessSection(
  props: Omit<Parameters<typeof DevicesAccessSection>[0], "network">,
) {
  const network = useHostNetworkScope(props.serverId);
  return <DevicesAccessSection {...props} network={network} />;
}

/** `children` is the pairing section, which draws the list once it can manage paired devices. */
export function ConnectedDevicesView({
  serverId,
  canAdminister = false,
  children,
}: {
  serverId: string;
  canAdminister?: boolean;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const connectionStatus = useHostRuntimeSnapshot(serverId)?.connectionStatus;
  const serverInfo = useSessionStore((state) => state.sessions[serverId]?.serverInfo ?? null);

  const isOnline = connectionStatus === "online";
  // COMPAT(connectedClients): added in v0.19.0, remove gate after 2027-06-01.
  const supportsConnectedClients = serverInfo?.features?.connectedClients === true;
  const supportsConnectedHosts = serverInfo?.features?.connectedHosts === true;
  const canViewClients =
    !serverInfo?.permissions || serverInfo.permissions.includes("access.manage");

  const clientsState = useConnectedClients(
    serverId,
    isOnline && supportsConnectedClients && canViewClients,
  );
  const outboundDirectory = useOutboundHosts(serverId, isOnline && supportsConnectedHosts);

  const { sessions, inboundDaemons, connectedClients, hostNameBySessionId, routedByHostSessionId } =
    useSessionGroups(clientsState);
  const outboundHosts = outboundDirectory?.hosts;
  const hasConnectedHosts = inboundDaemons.length > 0 || Boolean(outboundHosts?.length);
  const { renderSession, describeSession } = useSessionRows(hostNameBySessionId);
  const [claims, setClaims] = useState(0);
  const claim = useCallback(() => {
    setClaims((count) => count + 1);
    return () => setClaims((count) => count - 1);
  }, []);

  const known = isOnline && supportsConnectedClients && clientsState.status === "ready";
  const status = useMemo(
    () =>
      known ? null : (
        <ConnectedClientsCardBody
          isOnline={isOnline}
          hasServerInfo={Boolean(serverInfo)}
          supportsConnectedClients={supportsConnectedClients}
          canViewClients={canViewClients}
          clientsState={clientsState}
        />
      ),
    [known, isOnline, serverInfo, supportsConnectedClients, canViewClients, clientsState],
  );
  const hosts = useMemo(
    () =>
      isOnline && hasConnectedHosts ? (
        <SettingsSection title={t("devices.hosts.title")}>
          <SettingsCard testID="devices-connected-hosts-card">
            {inboundDaemons.map((daemon) => (
              <InboundDaemonRow
                key={daemon.sessionId}
                daemon={daemon}
                routedSessions={routedByHostSessionId.get(daemon.sessionId) ?? EMPTY_SESSIONS}
              />
            ))}
            {outboundHosts?.map((host) => (
              <OutboundHostRow key={host.registrationId} host={host} />
            ))}
          </SettingsCard>
        </SettingsSection>
      ) : null,
    [isOnline, hasConnectedHosts, t, inboundDaemons, routedByHostSessionId, outboundHosts],
  );
  const page = useMemo<DeviceListPage>(
    () => ({
      known,
      sessions: known ? sessions : EMPTY_SESSIONS,
      status,
      renderSession,
      describeSession,
      hosts,
      claim,
    }),
    [known, sessions, status, renderSession, describeSession, hosts, claim],
  );

  return (
    <DeviceListContext.Provider value={page}>
      <View>
        {canAdminister ? (
          <AdministeredAccessSection
            serverId={serverId}
            isOnline={isOnline}
            serverInfo={serverInfo}
          />
        ) : (
          <DevicesAccessSection
            serverId={serverId}
            isOnline={isOnline}
            serverInfo={serverInfo}
            network={null}
          />
        )}
        {claims ? null : (
          <>
            <ClientsOnlyList
              status={status}
              clients={connectedClients}
              renderSession={renderSession}
            />
            {hosts}
          </>
        )}
        {children}
      </View>
    </DeviceListContext.Provider>
  );
}

const styles = StyleSheet.create((theme) => ({
  nestedValue: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  nestedError: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.statusDanger,
  },
}));
