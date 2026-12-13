// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import type { TFunction } from "i18next";
import type {
  DaemonClientsSnapshot,
  DaemonSessionSummary,
  DaemonSessionTransport,
  WSClientType,
} from "@getpaseo/protocol/daemon-clients";
import type { DaemonPermission } from "@getpaseo/protocol/messages";
import type { HostDirectory, HostSummary } from "@getpaseo/protocol/hosts";
import {
  SettingsCard,
  SettingsCollapsibleRow,
  SettingsRow,
  SettingsSection,
} from "@/components/settings";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  DeviceListContext,
  type DeviceListPage,
} from "@/features/pairing/pair-device/device-list-context";
import { STATUS_DOTS, type StatusDotTone } from "@/features/pairing/pair-device/status-dot";
import { useHostRuntimeClient, useHostRuntimeSnapshot } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { formatConnectedDuration, summarizePermissions } from "./scope-summary";

const UPDATES_DOCS_URL = "https://paseo.sh/docs/updates";

function ScopePill({ permissions, t }: { permissions: readonly DaemonPermission[]; t: TFunction }) {
  const summary = summarizePermissions(permissions);
  let label: string;
  if (summary.kind === "full") {
    label = t("devices.scopes.fullAccess");
  } else if (summary.kind === "read_only") {
    label = t("devices.scopes.readOnly");
  } else if (summary.count === 1) {
    label = t("devices.scopes.countOne");
  } else {
    label = t("devices.scopes.countOther", { count: summary.count });
  }
  return <StatusBadge label={label} variant="muted" size="xs" />;
}

function PermissionPillsRow({
  permissions,
  t,
}: {
  permissions: readonly DaemonPermission[];
  t: TFunction;
}) {
  return (
    <SettingsRow label={t("devices.details.permissions")}>
      <View style={styles.scopePills}>
        {permissions.length > 0 ? (
          permissions.map((permission) => (
            <StatusBadge key={permission} label={permission} variant="muted" size="xs" />
          ))
        ) : (
          <Text style={styles.nestedValue}>{t("devices.scopes.none")}</Text>
        )}
      </View>
    </SettingsRow>
  );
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

function formatTransportLabel(
  transport: DaemonSessionTransport,
  viaHostName: string | null,
  t: TFunction,
): string {
  switch (transport) {
    case "local_ipc":
    case "local":
      return t("devices.transport.local");
    case "tailscale":
      return t("devices.transport.tailscale");
    case "relay":
      return t("devices.transport.relay");
    case "hub":
      return t("devices.transport.hub");
    case "via":
      return viaHostName
        ? t("devices.transport.via", { host: viaHostName })
        : t("devices.transport.viaHost");
    case "direct":
      return t("devices.transport.direct");
  }
}

function formatClientPlatformLabel(
  clientType: WSClientType,
  platform: string | null,
  t: TFunction,
): string {
  if (platform === "ios") return "iOS";
  if (platform === "android") return "Android";
  if (platform === "macos" || platform === "linux" || platform === "windows") {
    return t("devices.kind.desktop");
  }
  if (clientType === "browser" || platform === "web") return t("devices.kind.web");
  if (clientType === "mobile") return t("devices.kind.mobile");
  if (clientType === "hub") return t("devices.kind.hub");
  if (clientType === "cli") return "CLI";
  return "MCP";
}

function formatSessionTitle(session: DaemonSessionSummary, t: TFunction): string {
  if (session.isCurrentSession) return t("devices.connected.thisDevice");
  if (session.name) return session.name;
  return formatClientPlatformLabel(session.clientType, session.platform, t);
}

function formatSessionHint(
  session: DaemonSessionSummary,
  viaHostName: string | null,
  t: TFunction,
): string {
  const transport = formatTransportLabel(session.transport, viaHostName, t);
  const platform = formatClientPlatformLabel(session.clientType, session.platform, t);
  const detail = session.appVersion ? `${platform} ${session.appVersion}` : platform;
  return detail === transport ? transport : `${transport} · ${detail}`;
}

function ConnectedClientRow({
  session,
  viaHostName,
}: {
  session: DaemonSessionSummary;
  viaHostName: string | null;
}) {
  const { t } = useTranslation();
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
      <PermissionPillsRow permissions={session.permissions} t={t} />
      {connectedLabel ? (
        <SettingsRow label={t("devices.details.connected")}>
          <Text style={styles.nestedValue}>{connectedLabel}</Text>
        </SettingsRow>
      ) : null}
      {session.socketCount === 0 ? (
        <SettingsRow label={t("devices.details.status")}>
          <Text style={styles.nestedValue}>{t("devices.status.reconnecting")}</Text>
        </SettingsRow>
      ) : null}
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
      <PermissionPillsRow permissions={daemon.permissions} t={t} />
      {routedSessions.map((routed) => (
        <SettingsRow
          key={routed.sessionId}
          label={formatSessionTitle(routed, t)}
          hint={t("devices.hosts.routedSession")}
        >
          <ScopePill permissions={routed.permissions} t={t} />
        </SettingsRow>
      ))}
      {daemon.appVersion ? (
        <SettingsRow label={t("devices.details.version")}>
          <Text style={styles.nestedValue}>{daemon.appVersion}</Text>
        </SettingsRow>
      ) : null}
      {connectedLabel ? (
        <SettingsRow label={t("devices.details.connected")}>
          <Text style={styles.nestedValue}>{connectedLabel}</Text>
        </SettingsRow>
      ) : null}
      {daemon.socketCount === 0 ? (
        <SettingsRow label={t("devices.details.status")}>
          <Text style={styles.nestedValue}>{t("devices.status.reconnecting")}</Text>
        </SettingsRow>
      ) : null}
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
      {host.permissions ? <PermissionPillsRow permissions={host.permissions} t={t} /> : null}
      {host.error ? (
        <SettingsRow label={t("devices.details.error")}>
          <Text style={styles.nestedError}>{host.error.message}</Text>
        </SettingsRow>
      ) : null}
      {host.version ? (
        <SettingsRow label={t("devices.details.version")}>
          <Text style={styles.nestedValue}>{host.version}</Text>
        </SettingsRow>
      ) : null}
      {connectedLabel ? (
        <SettingsRow
          label={
            host.status === "online"
              ? t("devices.details.connected")
              : t("devices.details.lastSeen")
          }
        >
          <Text style={styles.nestedValue}>{connectedLabel}</Text>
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
  const updateLink = useMemo(
    () => ({ href: UPDATES_DOCS_URL, label: t("devices.tailscale.updateDocs") }),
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
        link={updateLink}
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

/** `children` is the pairing section, which draws the list once it can manage paired devices. */
export function ConnectedDevicesView({
  serverId,
  children,
}: {
  serverId: string;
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
  scopePills: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    gap: theme.spacing[1.5],
  },
  nestedValue: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  nestedError: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.statusDanger,
  },
}));
