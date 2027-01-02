// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { createHostPluginClientBundleStore } from "@/plugins/client-bundles";
import { pluginExecutionApprovals } from "@/plugins/execution-approval";
import { watchdog } from "@/watchdog";
import { createHostLogger } from "./host-logger";
import {
  createAgentArchiveReconciler,
  type AgentArchiveDesiredState,
  type AgentArchiveReconciler,
  type SetAgentArchiveDesiredBatchItem,
  type SetAgentArchiveDesiredOptions,
} from "./agent-archive-reconciler";
import { agentHistoryQueryKey, allAgentHistoryQueryRootKey } from "@/hooks/agent-history-query-key";
import type { OwnedSubscription } from "@getpaseo/client";
import { createHostChannelTransport } from "@getpaseo/client/internal/hosts";
import type { HostDirectory } from "@getpaseo/protocol/hosts";
import { previewTestTransport } from "./preview-test-transport";
import {
  previewTestEndpoint,
  isPreviewTestEndpoint,
  previewTestWebSocketUrl,
} from "./preview-test-endpoint";
import { supportsPeopleClient } from "@/features/account-billing/teams-people/availability/index";
import { forgetHostWake } from "@/features/host-presence/host-wake/runtime/index";
import {
  activeConnectionProbe,
  availableConnectionProbe,
  createDirectSocketClientConfig,
  createSshDaemonClient,
  isAvailableLocalProbe,
  revokeHostAccessGrant,
} from "@/features/host-presence/hosts/connection-factories";
import { mountHostSyncModules } from "@/features/host-presence/hosts/host-sync-mounts";
import {
  addPairedProfile,
  oneProfilePerComputer,
  withoutRoutesThroughOtherComputers,
} from "@/features/host-presence/hosts/registry-identity/index";
import { acceptsAccountKey } from "@/features/remote-routes/device-restore/saved-computer-key";

/** Retained here for the React Compiler warning-hook check. */
export function shouldShowHostRuntimeConnectionWarning(
  snapshot: HostRuntimeSnapshot | null,
): boolean {
  return (
    snapshot !== null &&
    !snapshot.isInitialConnectionPending &&
    (snapshot.connectionStatus === "offline" || snapshot.connectionStatus === "error")
  );
}
import { forgetHostPermissions, pruneHostPermissionsCache } from "@/runtime/host-permissions-cache";
import { isHostAccessEnded } from "@/runtime/host-access-ended";
import {
  OwnerConnectionOfferSchema,
  OwnerEnrollmentInvitationSchema,
  type OwnerEnrollmentInvitation,
  type OwnerConnectionOffer,
} from "@getpaseo/protocol/owner-lan";
import type { HostPlatform } from "@getpaseo/protocol/host-directory";
import {
  createContext,
  createElement,
  useContext,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import AsyncStorage from "@/storage/legacy-key-storage";
import equal from "fast-deep-equal/es6";
import {
  DaemonClient,
  createHelloRejectedError,
  normalizeHelloRejection,
  type DaemonClientConfig,
  type DaemonHelloRejection,
  type ConnectionState,
  type FetchAgentsEntry,
  type FetchAgentsOptions,
} from "@getpaseo/client/internal/daemon-client";
import {
  connectionFromListen,
  createRemoteSshHostConnection,
  defaultLifecycle,
  forgetUnreadableHost,
  isLoopbackDirectTcpConnection,
  writeHostRegistry,
  pinRelayProtectedSecurityInProfiles,
  readHostRegistry,
  upsertHostConnectionInProfiles,
  registryHasConnection,
  resolveHostConnectionScope,
  type HostConnection,
  type HostProfile,
  type UnreadableHostEntries,
  findReplacedRelayKey,
} from "@/types/host-connection";
import { dialsDirectly } from "@/features/password-connections/plain-direct";
import {
  defaultHostAppearance,
  type HostBadgeDisplay,
  type HostColor,
  type HostIcon,
} from "@/hosts/appearance";
import {
  buildDaemonWebSocketUrl,
  buildRelayWebSocketUrl,
  decodeOfferFragmentPayload,
  normalizeHostPort,
  parseRelayConnectionUri,
  shouldUseTlsForDefaultHostedRelay,
} from "@/utils/daemon-endpoints";
import { resolveAppVersion } from "@/utils/app-version";
import { resolveAppClientIdentity } from "@/devices/client-info";
import {
  ConnectionOfferSchema,
  ownerInvitationFromConnectionOffer,
  type ConnectionOffer,
} from "@getpaseo/protocol/connection-offer";
import { shouldUseDesktopDaemon } from "@/desktop/daemon/desktop-daemon";
import { isWeb } from "@/constants/platform";
import { isLocalPairingLink } from "@/features/pairing/invitation-link/local-link";
import { parseOwnerLanInvitationLink } from "@/features/remote-routes/remote-access/owner-invitation";
import {
  connectToDaemon,
  getConnectionAuthFailureReason,
  getConnectionHelloRejection,
} from "@/utils/test-daemon-connection";
import { isPasswordRefusal } from "@/hosts/host-refusal";
import { getOrCreateClientId } from "@/utils/client-id";
import { z } from "zod";
import {
  HostConfirmations,
  isHostLinkCancelled,
  type HostConfirmationRequest,
  type LinkSource,
} from "./host-confirmation";
import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { useBrowserStore } from "@/desktop/browser/store";
import { hasModifiedPanelsForServer } from "@/panels/panel-instance-attributes";
import { readValidatedString } from "@/storage/validated-storage";
import {
  isLocalIpcConnection,
  orderConnectionsForProbe,
  selectBestConnection,
  selectConnectionUpgrade,
  selectPriorityUpgradeConnection,
  type ConnectionCandidate,
  type ConnectionProbeState,
} from "@/utils/connection-selection";
import {
  buildDesktopDaemonTransportUrl,
  createDesktopDaemonTransportFactory,
} from "@/desktop/daemon/desktop-daemon-transport";
import { getDesktopHost } from "@/desktop/host";
import { replaceOwnerPairedHosts, setOwnerPairedHost } from "./owner-paired-hosts";
import {
  getOwnerEnrollmentClient,
  listSavedOwnerConnections,
  manageOwnerHost,
  createNativeOwnerTransportFactory,
  forgetNativeOwnerHost,
  closeRemotePreviewsForHost,
} from "@/features/remote-routes/remote-access/client";
import { CLIENT_CAPS } from "@getpaseo/protocol/client-capabilities";
import {
  archiveProviderSubagentsOptimistic,
  type ArchiveProviderSubagentsOptimisticResult,
} from "@/subagents/provider-store";
import { planTimelineTailFetch } from "@/timeline/timeline-sync-plan";
import {
  useSessionStore,
  toDaemonServerInfo,
  type Agent,
  type WorkspaceDescriptor,
  type ProjectDescriptor,
} from "@/stores/session-store";
import type { TurnLivenessTransition } from "@/timeline/turn-liveness";
import { useWorkspaceSetupStore } from "@/stores/workspace-setup-store";
import { invalidateCheckoutGitQueriesForServer } from "@/git/query-keys";
import { queryClient } from "@/data/query-client";
import { providerSnapshotCache } from "@/data/provider-snapshot-cache";
import {
  invalidateServerDataQueriesAfterReconnect,
  mountServerDataPushRouter,
} from "@/data/push-router";
import {
  getDesktopBrowserHostRegistration,
  mountBrowserAutomationDaemonClientHandler,
} from "@/desktop/browser/automation/handler";
import { schedulesQueryBaseKey } from "@/schedules/aggregated-schedules";
import { createHeldDelivery, type HeldDelivery } from "@/features/queueing/host-queue/deliver";
import { configureDeviceName } from "@/features/queueing/host-queue/device-name";
import { restoreHeld } from "@/features/queueing/host-queue/hold";
import { createHeldPorts } from "@/features/queueing/host-queue/ports";
import { normalizeAgentSnapshot } from "@/utils/agent-snapshots";
import { mountHeartbeatSync } from "@/schedules/heartbeat-sync";
import {
  applyFailedStartupSettings,
  discardFailedStartupSettings,
} from "@/composer/provider-switch";
import {
  DirectorySync,
  DirectoryRefreshSupersededError,
  type RefreshAgentDirectoryResult,
} from "@/runtime/directory-sync";
import { ReplicaCache } from "@/runtime/replica-cache";
import type { ReplicaRowStore } from "@/runtime/replica-cache/row-store";
import { createReplicaRowStore } from "@/runtime/replica-cache/row-store-factory";
import {
  createTimelineReplica,
  createViewedTimelineOwner,
  type TimelineReplica,
  type TimelineFetchOptions,
  type TimelineSettledOutcome,
  type ViewedTimelineOwner,
  type ViewedTimelineOwnerPorts,
} from "@/timeline/viewed-timeline-sync";
import { projectIconCache } from "@/projects/icon-cache";
import { createPerformanceTrace } from "@/performance/native-trace";
import { revokePushNotifications } from "@/push-notifications";
import { probeQuotaBlockedUntil } from "./probe-quota";
import { resolveActiveConnectionScope } from "@/utils/host-connection-presentation";
import { createAppFrameCodecs } from "./frame-codecs";
import { createAppWebSocketFactory } from "./websocket-factory";
import {
  getAccountPairingGeneration,
  registerAccountPairingCleanup,
  waitForAccountPairingCleanup,
} from "@/features/account-billing/account/pairing/index";
import { captureAccountSessionScope } from "@/features/account-billing/account/session/index";

export type HostRuntimeConnectionStatus = "idle" | "connecting" | "online" | "offline" | "error";
export type PairingNavigationTarget = "openProject" | "hostRoot" | "hostSettings";
export type HostRegistryStatus = "loading" | "ready";

/** One pairing flow started with `HostRuntimeStore.beginLinkPairing`. */
export interface LinkPairing {
  /** Enrolls the linked host. A declined review resolves as cancelled; other errors throw. */
  submit(link: string, password?: string): Promise<LinkPairingResult>;
}

export type LinkPairingResult =
  | { status: "connected"; profile: HostProfile; serverId: string; hostname: string | null }
  | { status: "cancelled" };

/** A pairing link whose host asked for a password. Amble enrollment never needs one. */
export interface PasswordRequiredPairing {
  link: string;
  pairing: LinkPairing;
}

export type ConnectionLinkImport =
  | { status: "connected"; serverId: string }
  | ({ status: "password_required" } & PasswordRequiredPairing)
  | { status: "cancelled" };

export type ActiveConnection =
  | { type: "routed"; endpoint: string; display: string }
  | { type: "directTcp"; endpoint: string; display: string }
  | { type: "directSocket"; endpoint: string; display: "socket" }
  | { type: "directPipe"; endpoint: string; display: "pipe" }
  | { type: "remoteSsh"; endpoint: string; display: string }
  | { type: "relay"; endpoint: string; display: "relay" };

export type HostRuntimeAgentDirectoryStatus =
  | "idle"
  | "initial_loading"
  | "revalidating"
  | "ready"
  | "error_before_first_success"
  | "error_after_ready";

export interface HostRuntimeSnapshot {
  serverId: string;
  activeConnectionId: string | null;
  activeConnection: ActiveConnection | null;
  connectionStatus: HostRuntimeConnectionStatus;
  /** A foreground liveness check; retained content remains usable while it runs. */
  isCheckingConnection?: boolean;
  /** Suppress startup warnings while the first connection attempt has time to settle. */
  isInitialConnectionPending?: boolean;
  client: DaemonClient | null;
  lastError: string | null;
  helloRejection?: DaemonHelloRejection | null;
  helloRejectionEpisode?: number;
  authFailureReason?: "password_required" | "incorrect_password" | null;
  lastOnlineAt: string | null;
  agentDirectoryStatus: HostRuntimeAgentDirectoryStatus;
  agentDirectoryError: string | null;
  hasEverLoadedAgentDirectory: boolean;
  /** The first connection attempt ended, online or not; later reconnect attempts are retries. */
  hasEverSettledConnection: boolean;
  probeByConnectionId: Map<string, ConnectionProbeState>;
  clientGeneration: number;
  connectionEpoch: number;
}

type HostRuntimeSnapshotPatch = Partial<Omit<HostRuntimeSnapshot, "serverId" | "clientGeneration">>;

function setSnapshotPatchField<Key extends keyof HostRuntimeSnapshotPatch>(
  patch: HostRuntimeSnapshotPatch,
  key: Key,
  value: HostRuntimeSnapshot[Key],
): void {
  patch[key] = value;
}

function isSettledConnectionStatus(status: HostRuntimeConnectionStatus): boolean {
  return status === "online" || status === "offline" || status === "error";
}

export function isHostRuntimeConnected(snapshot: HostRuntimeSnapshot | null): boolean {
  return snapshot?.connectionStatus === "online";
}

export function isHostRuntimeDirectoryLoading(snapshot: HostRuntimeSnapshot | null): boolean {
  if (!snapshot) {
    return true;
  }
  if (
    snapshot.agentDirectoryStatus === "initial_loading" ||
    snapshot.agentDirectoryStatus === "revalidating"
  ) {
    return true;
  }
  return (
    !snapshot.hasEverLoadedAgentDirectory &&
    (snapshot.connectionStatus === "connecting" || snapshot.connectionStatus === "online")
  );
}

function toErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function hashForLog(value: string): string {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) | 0;
  }
  return `h_${Math.abs(hash).toString(16)}`;
}

/** A daemon identity that negotiated protected relay security. */
export interface RelaySecurityPin {
  serverId: string;
  daemonPublicKeyB64: string;
}

export interface HostRuntimeControllerDeps {
  createClient: (input: {
    host: HostProfile;
    connection: HostConnection;
    clientId: string;
    runtimeGeneration: number;
  }) => DaemonClient;
  connectToDaemon: (input: {
    host: HostProfile;
    connection: HostConnection;
    timeoutMs?: number;
  }) => Promise<{
    client: DaemonClient;
    serverId: string;
    hostname: string | null;
    platform?: HostPlatform | null;
  }>;
  getClientId: () => Promise<string>;
  readInitialConnectionHint?: () => InitialDaemonConnectionHint | null;
  mountClientHandlers?: (input: {
    client: DaemonClient;
    host: HostProfile;
    connection: HostConnection;
  }) => () => void;
}

export interface HostRuntimeStorage {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
}

export interface HostRuntimeStartOptions {
  autoProbe?: boolean;
  initialConnection?: {
    connectionId: string;
    existingClient: DaemonClient;
  };
}

const PROBE_TICK_MS = 2_000;
const INITIAL_CONNECTION_GRACE_MS = 15_000;
const PROBE_STEADY_MS = 10_000;
const PROBE_MAX_BACKOFF_MS = 30_000;
const PROBE_INACTIVE_WHILE_ONLINE_INITIAL_MS = 120_000;
const PROBE_INACTIVE_WHILE_ONLINE_MAX_MS = 30 * 60_000;
const ACTIVE_RTT_WINDOW_MS = 60_000;
const ADAPTIVE_SWITCH_THRESHOLD_MS = 40;
const ADAPTIVE_SWITCH_MIN_IMPROVEMENT_RATIO = 0.35;
const MAX_STALE_TIMELINE_PAGE_ATTEMPTS = 3;
const MAX_SUPERSEDED_TIMELINE_FETCH_ATTEMPTS = 4;
const ADAPTIVE_SWITCH_CONSECUTIVE_PROBES = 3;
const CONFIGURED_OVERRIDE_BOOTSTRAP_RETRY_MS = 1_000;

function toActiveConnection(connection: HostConnection): ActiveConnection {
  if (connection.type === "routed")
    return {
      type: "routed",
      endpoint: connection.originServerId,
      display: `via ${connection.originServerId}`,
    };
  if (connection.type === "directSocket") {
    return {
      type: "directSocket",
      endpoint: connection.path,
      display: "socket",
    };
  }
  if (connection.type === "directPipe") {
    return {
      type: "directPipe",
      endpoint: connection.path,
      display: "pipe",
    };
  }
  if (connection.type === "remoteSsh") {
    return {
      type: "remoteSsh",
      endpoint: connection.host,
      display: connection.host,
    };
  }
  if (connection.type === "directTcp") {
    return {
      type: "directTcp",
      endpoint: connection.endpoint,
      display: connection.endpoint,
    };
  }
  return {
    type: "relay",
    endpoint: connection.relayEndpoint,
    display: "relay",
  };
}

type HostRuntimeConnectionMachineState =
  | { tag: "booting" }
  | {
      tag: "connecting";
      activeConnectionId: string;
      activeConnection: ActiveConnection;
    }
  | {
      tag: "online";
      activeConnectionId: string;
      activeConnection: ActiveConnection;
      lastOnlineAt: string;
    }
  | {
      tag: "offline";
      activeConnectionId: string | null;
      activeConnection: ActiveConnection | null;
    }
  | {
      tag: "error";
      activeConnectionId: string | null;
      activeConnection: ActiveConnection | null;
      message: string;
    };

type HostRuntimeConnectionMachineEvent =
  | { type: "select_connection"; connectionId: string; connection: ActiveConnection }
  | { type: "client_state"; state: ConnectionState; lastError: string | null }
  | { type: "connect_failed"; message: string }
  | { type: "active_connection_removed" }
  | { type: "no_connections" }
  | { type: "probes_unavailable" }
  | { type: "stopped" };

function extractPreviousConnectionRef(state: HostRuntimeConnectionMachineState): {
  id: string | null;
  connection: ActiveConnection | null;
} {
  if (
    state.tag === "connecting" ||
    state.tag === "online" ||
    state.tag === "offline" ||
    state.tag === "error"
  ) {
    return { id: state.activeConnectionId, connection: state.activeConnection };
  }
  return { id: null, connection: null };
}

function buildConnectionStateFromStatus(
  previousActiveConnectionId: string,
  previousActiveConnection: ActiveConnection,
  event: Extract<HostRuntimeConnectionMachineEvent, { type: "client_state" }>,
): HostRuntimeConnectionMachineState | null {
  const status = event.state.status;
  if (status === "connected") {
    return {
      tag: "online",
      activeConnectionId: previousActiveConnectionId,
      activeConnection: previousActiveConnection,
      lastOnlineAt: new Date().toISOString(),
    };
  }
  if (status === "connecting" || status === "idle") {
    return {
      tag: "connecting",
      activeConnectionId: previousActiveConnectionId,
      activeConnection: previousActiveConnection,
    };
  }
  if (status === "disposed") {
    return {
      tag: "offline",
      activeConnectionId: previousActiveConnectionId,
      activeConnection: previousActiveConnection,
    };
  }
  return null;
}

function resolveConnectionStateResult(
  previousActiveConnectionId: string,
  previousActiveConnection: ActiveConnection,
  event: Extract<HostRuntimeConnectionMachineEvent, { type: "client_state" }>,
): HostRuntimeConnectionMachineState {
  const statusResult = buildConnectionStateFromStatus(
    previousActiveConnectionId,
    previousActiveConnection,
    event,
  );
  if (statusResult) return statusResult;

  const disconnectedReason =
    event.state.status === "disconnected" ? (event.state.reason ?? null) : null;
  const reason = disconnectedReason ?? event.lastError ?? null;
  if (!reason || reason === "client_closed") {
    return {
      tag: "offline",
      activeConnectionId: previousActiveConnectionId,
      activeConnection: previousActiveConnection,
    };
  }
  return {
    tag: "error",
    activeConnectionId: previousActiveConnectionId,
    activeConnection: previousActiveConnection,
    message: reason,
  };
}

function nextConnectionMachineState(input: {
  state: HostRuntimeConnectionMachineState;
  event: HostRuntimeConnectionMachineEvent;
}): HostRuntimeConnectionMachineState {
  const { state, event } = input;

  if (event.type === "select_connection") {
    return {
      tag: "connecting",
      activeConnectionId: event.connectionId,
      activeConnection: event.connection,
    };
  }

  if (event.type === "connect_failed") {
    const failed = extractPreviousConnectionRef(state);
    return {
      tag: "error",
      activeConnectionId: failed.id,
      activeConnection: failed.connection,
      message: event.message,
    };
  }

  if (
    event.type === "no_connections" ||
    event.type === "probes_unavailable" ||
    event.type === "stopped" ||
    event.type === "active_connection_removed"
  ) {
    return {
      tag: "offline",
      activeConnectionId: null,
      activeConnection: null,
    };
  }

  const previous = extractPreviousConnectionRef(state);
  if (!previous.id || !previous.connection) {
    return state.tag === "booting"
      ? state
      : {
          tag: "offline",
          activeConnectionId: null,
          activeConnection: null,
        };
  }

  return resolveConnectionStateResult(previous.id, previous.connection, event);
}

function toSnapshotConnectionPatch(
  state: HostRuntimeConnectionMachineState,
  connectionEpoch: number,
): Pick<
  HostRuntimeSnapshot,
  | "activeConnectionId"
  | "activeConnection"
  | "connectionStatus"
  | "lastError"
  | "lastOnlineAt"
  | "connectionEpoch"
> {
  if (state.tag === "booting") {
    return {
      activeConnectionId: null,
      activeConnection: null,
      connectionStatus: "connecting",
      lastError: null,
      lastOnlineAt: null,
      connectionEpoch,
    };
  }
  if (state.tag === "connecting") {
    return {
      activeConnectionId: state.activeConnectionId,
      activeConnection: state.activeConnection,
      connectionStatus: "connecting",
      lastError: null,
      lastOnlineAt: null,
      connectionEpoch,
    };
  }
  if (state.tag === "online") {
    return {
      activeConnectionId: state.activeConnectionId,
      activeConnection: state.activeConnection,
      connectionStatus: "online",
      lastError: null,
      lastOnlineAt: state.lastOnlineAt,
      connectionEpoch,
    };
  }
  if (state.tag === "offline") {
    return {
      activeConnectionId: state.activeConnectionId,
      activeConnection: state.activeConnection,
      connectionStatus: "offline",
      lastError: null,
      lastOnlineAt: null,
      connectionEpoch,
    };
  }
  return {
    activeConnectionId: state.activeConnectionId,
    activeConnection: state.activeConnection,
    connectionStatus: "error",
    lastError: state.message,
    lastOnlineAt: null,
    connectionEpoch,
  };
}

function buildConnectionCandidates(host: HostProfile): ConnectionCandidate[] {
  return host.connections.map((connection) => ({
    connectionId: connection.id,
    connection,
  }));
}

/**
 * A pin learned from the active client is already enforced by that client, so
 * it keeps running. A pin that arrived from elsewhere (a strict offer) while
 * the active client is still legacy needs a client that enforces it.
 */
function connectionNeedsNewClient(
  previous: HostConnection,
  next: HostConnection,
  activeClient: DaemonClient | null,
): boolean {
  if (previous.type === "relay" && next.type === "relay") {
    const { minimumSecurityMode: previousPin, ...previousRest } = previous;
    const { minimumSecurityMode: nextPin, ...nextRest } = next;
    if (!equal(previousRest, nextRest)) return true;
    return (
      nextPin === "protected" &&
      previousPin !== "protected" &&
      activeClient?.relaySecurityFloor !== "protected"
    );
  }
  return !equal(previous, next);
}

function findConnectionById(host: HostProfile, connectionId: string | null): HostConnection | null {
  if (!connectionId) {
    return null;
  }
  return host.connections.find((connection) => connection.id === connectionId) ?? null;
}

function probeIntervalForConnection(
  firstSeenAt: number,
  isActiveOnline: boolean,
  hasActiveOnlineConnection: boolean,
  inactiveOnlineIntervalMs: number,
  now: number,
): number {
  if (isActiveOnline) {
    return PROBE_STEADY_MS;
  }
  if (hasActiveOnlineConnection) {
    return inactiveOnlineIntervalMs;
  }
  const age = now - firstSeenAt;
  if (age < 10_000) return 2_000;
  if (age < 30_000) return 5_000;
  if (age < 60_000) return PROBE_STEADY_MS;
  return PROBE_MAX_BACKOFF_MS;
}

function createRoutedTransportFactory(
  getOrigin: () => DaemonClient,
  serverId: string,
  scopeId: string,
): ReturnType<typeof createHostChannelTransport> {
  // Resolve the gateway for each attempt, including retries of an adopted probe client.
  return (options) => createHostChannelTransport(getOrigin(), serverId, scopeId, null)(options);
}

export async function buildRoutedProbeClientConfig(params: {
  getOrigin: () => DaemonClient;
  serverId: string;
  capabilities?: DaemonClientConfig["capabilities"];
  trace?: DaemonClientConfig["trace"];
  getClientId?: () => Promise<string>;
  resolveClientIdentity?: typeof resolveAppClientIdentity;
  probeScopeId?: string;
}): Promise<DaemonClientConfig> {
  const clientId = await (params.getClientId ?? getOrCreateClientId)();
  const probeScopeId = params.probeScopeId ?? crypto.randomUUID();
  const appIdentity = (params.resolveClientIdentity ?? resolveAppClientIdentity)();
  return {
    url: "ws://routed-host/ws",
    clientId,
    clientType: appIdentity.clientType,
    clientInfo: appIdentity.clientInfo,
    frameCodecs: createAppFrameCodecs(),
    transportFactory: createRoutedTransportFactory(params.getOrigin, params.serverId, probeScopeId),
    reconnect: { enabled: false },
    logger: createHostLogger(() => params.serverId),
    appVersion: resolveAppVersion() ?? undefined,
    ...(params.capabilities ? { capabilities: params.capabilities } : {}),
    ...(params.trace ? { trace: params.trace } : {}),
    createPluginClientBundleStore: createHostPluginClientBundleStore,
  };
}

function createDefaultDeps(): HostRuntimeControllerDeps {
  const browserHostRegistration = getDesktopBrowserHostRegistration();
  // Commands that need a host feature are advertised per connection by the handler.
  const browserAutomationCapabilities = browserHostRegistration
    ? {
        [CLIENT_CAPS.browserHost]: {
          ...browserHostRegistration,
          supportedCommands: browserHostRegistration.supportedCommands.filter(
            (command) =>
              command !== "list_view_targets" &&
              command !== "focus_view" &&
              command !== "list_workflow_targets" &&
              command !== "open_workflow" &&
              command !== "request_file_download" &&
              command !== "emulate_device" &&
              command !== "probe_press" &&
              command !== "sign_ins" &&
              command !== "sign_out",
          ),
        },
      }
    : undefined;
  const appCapabilities = {
    [CLIENT_CAPS.pluginDictationAudio]: true,
    [CLIENT_CAPS.pluginTerminalAppearance]: true,
    [CLIENT_CAPS.pluginChords]: true,
    [CLIENT_CAPS.pluginHostSidebar]: true,
    [CLIENT_CAPS.fileTransfer]: true,
    ...browserAutomationCapabilities,
    ...(supportsPeopleClient ? { [CLIENT_CAPS.teamsPeople]: true } : {}),
    // The app lists, opens and resumes workspaces that belong to no project.
    [CLIENT_CAPS.projectlessWorkspaces]: true,
    // The app inspects before archiving and confirms the host's warnings, so the host may block an
    // unconfirmed archive instead of archiving and keeping the files.
    [CLIENT_CAPS.workspaceArchiveWarnings]: true,
    // The app filters archivedAt in provider-store selectors and hydrates archived tabs from timeline.get.
    [CLIENT_CAPS.providerSubagentArchive]: true,
    // Removing a provider copy says that its folder and conversations are deleted.
    [CLIENT_CAPS.providerCopyRemoval]: true,
  };

  return {
    createClient: ({ host, connection, clientId, runtimeGeneration }) => {
      const desktopTransportFactory = createDesktopDaemonTransportFactory();
      const webSocketConfig = { webSocketFactory: createAppWebSocketFactory() };
      const appIdentity = resolveAppClientIdentity();
      const base = {
        suppressSendErrors: true,
        clientId,
        clientType: appIdentity.clientType,
        clientInfo: appIdentity.clientInfo,
        appVersion: resolveAppVersion() ?? undefined,
        runtimeGeneration,
        capabilities: appCapabilities,
        frameCodecs: createAppFrameCodecs(),
        trace: createPerformanceTrace({ host: host.serverId, connection: connection.id }),
        logger: createHostLogger(() => host.serverId),
        providerSnapshots: "wire",
        createPluginClientBundleStore: createHostPluginClientBundleStore,
        ...(host.password ? { password: host.password } : {}),
      } satisfies Omit<DaemonClientConfig, "url">;
      // Saved routes through another computer are removed on load; none is ever opened.
      if (connection.type === "routed") throw new Error("ROUTE_THROUGH_COMPUTER_REFUSED");
      if (connection.type === "directSocket" || connection.type === "directPipe") {
        return new DaemonClient(
          createDirectSocketClientConfig(base, connection, desktopTransportFactory),
        );
      }
      if (connection.type === "remoteSsh") {
        return createSshDaemonClient(base, connection, desktopTransportFactory);
      }
      if (connection.type === "directTcp" && !connection.ownerLan) {
        // The desktop's built-in daemon on loopback, or another computer whose daemon
        // password we hold. Anything else off-loopback requires explicit owner pairing.
        if (dialsDirectly(connection) || isPreviewTestEndpoint(connection.endpoint)) {
          return new DaemonClient({
            ...base,
            ...webSocketConfig,
            transportFactory: previewTestTransport(connection.endpoint),
            ...(connection.password ? { password: connection.password } : {}),
            url:
              previewTestWebSocketUrl(connection.endpoint) ??
              buildDaemonWebSocketUrl(connection.endpoint, {
                useTls: connection.useTls ?? false,
              }),
          });
        }
        throw new Error("OWNER_REPAIR_REQUIRED");
      }
      const expectedEndpoint = connection.type === "directTcp" ? connection.endpoint : undefined;
      if (getDesktopHost()?.remoteOwner && desktopTransportFactory) {
        return new DaemonClient({
          ...base,
          transportFactory: desktopTransportFactory,
          url: buildDesktopDaemonTransportUrl({
            transportType: "ownerRelay",
            serverId: host.serverId,
            expectedEndpoint,
          }),
        });
      }
      const nativeOwnerTransport = createNativeOwnerTransportFactory(
        host.serverId,
        expectedEndpoint,
      );
      if (nativeOwnerTransport)
        return new DaemonClient({
          ...base,
          url: "paseo-owner://" + encodeURIComponent(host.serverId),
          transportFactory: nativeOwnerTransport,
        });
      if (connection.type === "directTcp") throw new Error("OWNER_REPAIR_REQUIRED");
      return new DaemonClient({
        ...base,
        ...webSocketConfig,
        url: buildRelayWebSocketUrl({
          endpoint: connection.relayEndpoint,
          useTls: connection.useTls ?? shouldUseTlsForDefaultHostedRelay(connection.relayEndpoint),
          serverId: host.serverId,
          ...(connection.routeId ? { routeId: connection.routeId } : {}),
        }),
        e2ee: {
          enabled: true,
          daemonPublicKeyB64: connection.daemonPublicKeyB64,
          ...(connection.minimumSecurityMode
            ? { minimumMode: connection.minimumSecurityMode }
            : {}),
        },
      });
    },
    connectToDaemon: async ({ host, connection, timeoutMs }) => {
      if (connection.type === "routed") throw new Error("ROUTE_THROUGH_COMPUTER_REFUSED");
      return connectToDaemon(connection, {
        ...(host.serverId ? { serverId: host.serverId } : {}),
        ...(host.password ? { password: host.password } : {}),
        ...(timeoutMs !== undefined ? { timeoutMs } : {}),
        capabilities: appCapabilities,
        trace: createPerformanceTrace({ host: host.serverId, connection: connection.id }),
        createPluginClientBundleStore: createHostPluginClientBundleStore,
      });
    },
    getClientId: () => getOrCreateClientId(),
    mountClientHandlers: ({ client, host }) => {
      // Old hosts must never receive the new RPC: the capability gate re-reads
      // server_info, so a host that never advertises hostWakeGrant gets no sync.
      const unmountHostSync = mountHostSyncModules({
        serverId: host.serverId,
        client,
        getClient: (id) => getHostRuntimeStore().getClient(id),
        subscribeRuntime: (listener) => getHostRuntimeStore().subscribeAll(listener),
      });
      const unmountPushRouter = mountServerDataPushRouter({
        client,
        queryClient,
        serverId: host.serverId,
      });
      const unmountHeartbeatSync = mountHeartbeatSync({ queryClient, serverId: host.serverId });
      const unmountServerData = () => {
        unmountHeartbeatSync();
        unmountHostSync();
        unmountPushRouter();
      };
      if (!browserHostRegistration) {
        return unmountServerData;
      }
      const unmountBrowserAutomation = mountBrowserAutomationDaemonClientHandler(
        client,
        browserHostRegistration,
        { serverId: host.serverId },
      );
      return () => {
        unmountBrowserAutomation();
        unmountServerData();
      };
    },
  };
}

export class HostRuntimeController {
  private host: HostProfile;
  private deps: HostRuntimeControllerDeps;
  private onReconcileServerId: ((oldId: string, newId: string) => void) | null;
  private onRelayProtectedSecurityNegotiated: ((input: RelaySecurityPin) => void) | null;
  private connectionMachineState: HostRuntimeConnectionMachineState;
  private connectionEpoch = 0;
  private snapshot: HostRuntimeSnapshot;
  private listeners = new Set<() => void>();
  private activeClient: DaemonClient | null = null;
  private connectionVerification: Promise<void> | null = null;
  private connectionRefresh: Promise<void> | null = null;
  private unsubscribeClientStatus: (() => void) | null = null;
  private unsubscribeClientHandlers: (() => void) | null = null;
  private probeIntervalHandle: ReturnType<typeof setInterval> | null = null;
  private initialConnectionWarningTimer: ReturnType<typeof setTimeout> | null = null;
  private initialConnectionWarningDeadline: number | null = null;
  private started = false;
  private connectionFirstSeenAt = new Map<string, number>();
  private connectionLastProbedAt = new Map<string, number>();
  private connectionQuotaBlockedUntil = new Map<string, number>();
  private switchCandidateConnectionId: string | null = null;
  private switchCandidateHitCount = 0;
  private inactiveOnlineProbeBackoffStep = 0;
  private activeRttSamples: Array<{ at: number; rttMs: number }> = [];
  private clientIdPromise: Promise<string> | null = null;
  private clientIdHash: string | null = null;
  private hostUpdateVersion = 0;
  private switchRequestVersion = 0;
  private probeRequestVersion = 0;
  private probeCycleInFlight: Promise<void> | null = null;
  private hostUpdateInFlight: Promise<void> | null = null;
  private readonly refusedConnectionIds = new Set<string>();

  constructor(input: {
    host: HostProfile;
    deps?: HostRuntimeControllerDeps;
    onReconcileServerId?: (oldId: string, newId: string) => void;
    onRelayProtectedSecurityNegotiated?: (input: RelaySecurityPin) => void;
  }) {
    this.host = input.host;
    this.deps = input.deps ?? createDefaultDeps();
    this.onReconcileServerId = input.onReconcileServerId ?? null;
    this.onRelayProtectedSecurityNegotiated = input.onRelayProtectedSecurityNegotiated ?? null;
    this.connectionMachineState = {
      tag: "booting",
    };
    this.snapshot = {
      serverId: this.host.serverId,
      ...toSnapshotConnectionPatch(this.connectionMachineState, this.connectionEpoch),
      client: null,
      isInitialConnectionPending: true,
      helloRejection: null,
      helloRejectionEpisode: 0,
      agentDirectoryStatus: "idle",
      agentDirectoryError: null,
      hasEverLoadedAgentDirectory: false,
      hasEverSettledConnection: false,
      probeByConnectionId: new Map(),
      clientGeneration: 0,
    };
  }

  getSnapshot(): HostRuntimeSnapshot {
    return this.snapshot;
  }

  getClient(): DaemonClient | null {
    return this.snapshot.client;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async start(options?: HostRuntimeStartOptions): Promise<void> {
    if (this.started) {
      return;
    }
    this.started = true;
    this.trackConnectionFirstSeen();
    if (options?.initialConnection) {
      await this.switchToConnection({
        connectionId: options.initialConnection.connectionId,
        existingClient: options.initialConnection.existingClient,
      });
      if (!this.started) return;
    }
    await this.runProbeCycleNow();
    if (!this.started) return;
    if (options?.autoProbe !== false) {
      this.probeIntervalHandle = setInterval(() => {
        void this.runProbeCycleNow();
      }, PROBE_TICK_MS);
    }
  }

  async stop(): Promise<void> {
    this.hostUpdateVersion += 1;
    this.switchRequestVersion += 1;
    this.probeRequestVersion += 1;
    this.started = false;
    this.clearInitialConnectionWarningTimer();
    if (this.probeIntervalHandle) {
      clearInterval(this.probeIntervalHandle);
      this.probeIntervalHandle = null;
    }
    if (this.unsubscribeClientStatus) {
      this.unsubscribeClientStatus();
      this.unsubscribeClientStatus = null;
    }
    if (this.unsubscribeClientHandlers) {
      this.unsubscribeClientHandlers();
      this.unsubscribeClientHandlers = null;
    }
    if (this.activeClient) {
      const prev = this.activeClient;
      this.activeClient = null;
      await prev.close().catch(() => undefined);
    }
    this.resetSwitchCandidate();
    this.clearActiveRttSamples();
    this.resetInactiveOnlineProbeBackoff();
    this.applyConnectionEvent({ type: "stopped" });
    this.updateSnapshot({
      ...toSnapshotConnectionPatch(this.connectionMachineState, this.connectionEpoch),
      client: null,
    });
  }

  updateHost(host: HostProfile): Promise<void> {
    const updateVersion = ++this.hostUpdateVersion;
    const run = this.performUpdateHost(host, updateVersion).finally(() => {
      if (this.hostUpdateInFlight === run) {
        this.hostUpdateInFlight = null;
      }
    });
    this.hostUpdateInFlight = run;
    return run;
  }

  async waitForHostUpdate(): Promise<void> {
    if (this.hostUpdateInFlight) {
      await this.hostUpdateInFlight;
    }
  }

  private async performUpdateHost(host: HostProfile, updateVersion: number): Promise<void> {
    const passwordChanged = this.host.password !== host.password;
    const connectionsChanged = !equal(this.host.connections, host.connections);
    const preferredChanged =
      this.host.preferredConnectionId !== host.preferredConnectionId &&
      host.preferredConnectionId !== this.snapshot.activeConnectionId;
    if (passwordChanged || connectionsChanged || preferredChanged) {
      this.probeRequestVersion += 1;
      this.probeCycleInFlight = null;
      this.refusedConnectionIds.clear();
      this.updateSnapshot({ helloRejection: null });
      this.resetSwitchCandidate();
      this.resetInactiveOnlineProbeBackoff();
      this.connectionLastProbedAt.clear();
    }
    const activeConnectionId = this.snapshot.activeConnectionId;
    const previousActiveConnection = findConnectionById(this.host, activeConnectionId);
    this.host = host;
    this.trackConnectionFirstSeen();
    const nextActiveConnection = findConnectionById(this.host, activeConnectionId);
    if (activeConnectionId && previousActiveConnection && !nextActiveConnection) {
      this.switchRequestVersion += 1;
      await this.disposePreviousActiveClient();
      if (!this.isCurrentHostUpdate(updateVersion)) return;
      this.applyConnectionEvent({ type: "active_connection_removed" });
      this.updateSnapshot({
        ...toSnapshotConnectionPatch(this.connectionMachineState, this.connectionEpoch),
        client: null,
      });
    } else if (
      activeConnectionId &&
      previousActiveConnection &&
      nextActiveConnection &&
      (connectionNeedsNewClient(
        previousActiveConnection,
        nextActiveConnection,
        this.activeClient,
      ) ||
        passwordChanged)
    ) {
      this.connectionLastProbedAt.delete(activeConnectionId);
      await this.switchToConnection({
        connectionId: activeConnectionId,
        // Forced: the connection params changed, so the live client no longer matches.
        force: true,
        keepActiveUntilConnected: passwordChanged && this.snapshot.connectionStatus === "online",
      });
      if (!this.isCurrentHostUpdate(updateVersion)) return;
    }
    if (!this.isCurrentHostUpdate(updateVersion)) return;
    await this.runProbeCycleNow();
  }

  ensureConnected(options?: { verify?: boolean }): void {
    if (options?.verify) {
      this.resetInactiveOnlineProbeBackoff();
    }
    const client = this.activeClient;
    if (!client) {
      if (this.started) void this.runProbeCycleNow();
      return;
    }
    const verification = client.ensureConnected(options) ?? undefined;
    if (
      !verification ||
      this.snapshot.connectionStatus !== "online" ||
      this.connectionVerification === verification
    )
      return;
    this.connectionVerification = verification;
    this.updateSnapshot({ isCheckingConnection: true });
    const settled = () => {
      if (this.activeClient !== client || this.connectionVerification !== verification) return;
      this.connectionVerification = null;
      this.updateSnapshot({ isCheckingConnection: false });
    };
    void verification.then(settled, settled);
  }

  async reconnectVia(originServerId: string): Promise<void> {
    const routes = this.host.connections.filter(
      (connection) =>
        connection.type === "routed" &&
        connection.originServerId === originServerId &&
        !this.refusedConnectionIds.has(connection.id),
    );
    if (routes.length === 0 || !this.started || isHostRuntimeConnected(this.snapshot)) return;
    if (routes.some((route) => route.id === this.snapshot.activeConnectionId))
      this.ensureConnected();
    await this.probeCycleInFlight;
    if (!this.started || this.snapshot.connectionStatus === "online") return;
    for (const route of routes) this.connectionLastProbedAt.delete(route.id);
    await this.runProbeCycleNow();
  }

  markAgentDirectorySyncLoading(): void {
    const status = this.snapshot.hasEverLoadedAgentDirectory ? "revalidating" : "initial_loading";
    this.updateSnapshot({
      agentDirectoryStatus: status,
      agentDirectoryError: null,
    });
  }

  /** Explicit refresh re-runs the saved transport's pinned LAN-first selection. */
  refreshConnection(): Promise<void> {
    if (this.connectionRefresh) return this.connectionRefresh;
    const refresh = (async () => {
      const { activeConnectionId, activeConnection, connectionStatus } = this.snapshot;
      if (
        connectionStatus === "online" &&
        activeConnectionId &&
        activeConnection?.type === "relay"
      ) {
        // A liveness check keeps a healthy relay open after returning to Wi-Fi.
        // Reuse activation and admission; discovery never grants host access.
        await this.activateConnection({ connectionId: activeConnectionId });
      } else {
        this.ensureConnected({ verify: true });
        await this.connectionVerification;
        if (this.snapshot.connectionStatus !== "online") await this.runProbeCycleNow();
      }
    })().finally(() => {
      if (this.connectionRefresh === refresh) this.connectionRefresh = null;
    });
    this.connectionRefresh = refresh;
    return refresh;
  }

  /**
   * User-triggered repair: a saved route may be backoff-blocked or the active
   * transport may be wedged, so probe every saved route now instead of waiting.
   * Auth rejections and quota blocks stay in force; those need a real fix.
   */
  async repairConnection(): Promise<void> {
    const wasOnlineRelay =
      this.snapshot.connectionStatus === "online" &&
      this.snapshot.activeConnection?.type === "relay";
    this.connectionLastProbedAt.clear();
    await this.refreshConnection();
    if (this.snapshot.connectionStatus === "online" || !wasOnlineRelay) return;
    // Refresh only re-admits an established relay; a failed admission still
    // needs the forced probe that every other state already runs.
    this.connectionLastProbedAt.clear();
    await this.runProbeCycleNow();
  }

  markAgentDirectorySyncReady(): void {
    this.updateSnapshot({
      agentDirectoryStatus: "ready",
      agentDirectoryError: null,
      hasEverLoadedAgentDirectory: true,
    });
  }

  markAgentDirectorySyncError(error: string): void {
    const hasEverLoadedAgentDirectory = this.snapshot.hasEverLoadedAgentDirectory;
    this.updateSnapshot({
      agentDirectoryStatus: hasEverLoadedAgentDirectory
        ? "error_after_ready"
        : "error_before_first_success",
      agentDirectoryError: error,
      hasEverLoadedAgentDirectory,
    });
  }

  markAgentDirectorySyncIdle(): void {
    this.updateSnapshot({
      agentDirectoryStatus: this.snapshot.hasEverLoadedAgentDirectory ? "ready" : "idle",
      agentDirectoryError: null,
    });
  }

  markStartupError(message: string): void {
    this.applyConnectionEvent({ type: "connect_failed", message });
    this.updateSnapshot({
      ...toSnapshotConnectionPatch(this.connectionMachineState, this.connectionEpoch),
    });
  }

  async activateConnection(input: {
    connectionId: string;
    existingClient?: DaemonClient;
  }): Promise<void> {
    // Explicit activation (user action or store upsert) always runs: it either
    // adopts the provided probe client or recreates the connection client.
    await this.switchToConnection({ ...input, force: true });
  }

  /**
   * Measures the active connection's round-trip time when the host is online and no sample has
   * landed yet (for example right after connecting, before the first heartbeat interval fires).
   */
  async refreshActiveLatency(): Promise<void> {
    const activeConnectionId = this.snapshot.activeConnectionId;
    const activeClient = this.snapshot.client;
    if (
      this.snapshot.connectionStatus !== "online" ||
      !activeConnectionId ||
      !activeClient ||
      activeClient.getConnectionState().status !== "connected"
    ) {
      return;
    }
    const existing = this.snapshot.probeByConnectionId.get(activeConnectionId);
    if (existing?.status === "available") {
      return;
    }
    const existingRtt = activeClient.getLastLivenessRttMs();
    if (existingRtt !== null) {
      this.recordActiveLatencySample(activeConnectionId, existingRtt);
      return;
    }
    try {
      const rttMs = await activeClient.measureLatency({ timeoutMs: 3_000 });
      if (
        this.snapshot.activeConnectionId !== activeConnectionId ||
        this.snapshot.client !== activeClient ||
        this.snapshot.connectionStatus !== "online"
      ) {
        return;
      }
      this.recordActiveLatencySample(activeConnectionId, rttMs);
    } catch {
      // A latency probe never drives teardown; the heartbeat owns liveness.
    }
  }

  private setConnectionProbe(connectionId: string, probe: ConnectionProbeState): void {
    const probeByConnectionId = new Map(this.snapshot.probeByConnectionId);
    probeByConnectionId.set(connectionId, probe);
    this.updateSnapshot({ probeByConnectionId });
  }

  private recordActiveLatencySample(connectionId: string, rttMs: number): void {
    this.recordActiveRttSample(rttMs, performance.now());
    this.setConnectionProbe(connectionId, { status: "available", latencyMs: rttMs });
  }

  async runProbeCycleNow(options?: { clearRefusals?: boolean }): Promise<void> {
    if (options?.clearRefusals) {
      this.probeRequestVersion += 1;
      this.refusedConnectionIds.clear();
      this.connectionLastProbedAt.clear();
      this.updateSnapshot({ helloRejection: null });
      this.probeCycleInFlight = null;
    } else if (this.probeCycleInFlight) {
      return this.probeCycleInFlight;
    }

    const cycle = this.runProbeCycle().finally(() => {
      if (this.probeCycleInFlight === cycle) {
        this.probeCycleInFlight = null;
      }
    });
    this.probeCycleInFlight = cycle;
    return cycle;
  }

  /**
   * For a daemon that has only just come up: a host with no client yet is probed now instead of on
   * the next retry tick. A host that has a client is left to it, so a probe cannot move the host to
   * another route while that client reconnects.
   */
  probeNowIfUnconnected(): Promise<void> {
    if (this.activeClient) return Promise.resolve();
    // Restarts probing: failures from before the daemon was up say nothing about it now.
    return this.runProbeCycleNow({ clearRefusals: true });
  }

  private async runProbeCycle(): Promise<void> {
    this.beginInitialConnectionAttempt();
    const requestVersion = ++this.probeRequestVersion;
    if (this.host.connections.length === 0) {
      if (!this.isCurrentProbeRequest(requestVersion)) {
        return;
      }
      this.applyConnectionEvent({ type: "no_connections" });
      this.updateSnapshot({
        ...toSnapshotConnectionPatch(this.connectionMachineState, this.connectionEpoch),
        probeByConnectionId: new Map(),
      });
      return;
    }

    const now = performance.now();
    const isOnline = this.snapshot.connectionStatus === "online";
    const activeConnectionId = this.snapshot.activeConnectionId;
    const hasActiveOnlineConnection = isOnline && activeConnectionId !== null;

    const inactiveOnlineIntervalMs = this.inactiveOnlineProbeIntervalMs();
    const connectionsToProbe = orderConnectionsForProbe(
      this.host.connections.filter((connection) => {
        if (now < (this.connectionQuotaBlockedUntil.get(connection.id) ?? 0)) {
          return false;
        }
        if (this.refusedConnectionIds.has(connection.id)) return false;
        const lastProbed = this.connectionLastProbedAt.get(connection.id);
        if (lastProbed == null) {
          return true;
        }
        const firstSeen = this.connectionFirstSeenAt.get(connection.id) ?? now;
        const isActiveOnline = isOnline && connection.id === activeConnectionId;
        const interval =
          hasActiveOnlineConnection &&
          this.snapshot.activeConnection &&
          resolveActiveConnectionScope(this.snapshot.activeConnection) !== "local" &&
          connection.id !== activeConnectionId &&
          resolveHostConnectionScope(connection) === "local"
            ? 15_000
            : probeIntervalForConnection(
                firstSeen,
                isActiveOnline,
                hasActiveOnlineConnection,
                inactiveOnlineIntervalMs,
                now,
              );
        return now - lastProbed >= interval;
      }),
      this.host.preferredConnectionId,
    );

    if (connectionsToProbe.length === 0) {
      return;
    }

    const initialProbes = new Map(this.snapshot.probeByConnectionId);
    for (const connection of connectionsToProbe) {
      this.connectionLastProbedAt.set(connection.id, performance.now());
      const existingProbe = initialProbes.get(connection.id);
      const shouldPreserveActiveLatency =
        isOnline && connection.id === activeConnectionId && existingProbe?.status === "available";
      if (!shouldPreserveActiveLatency) {
        initialProbes.set(connection.id, {
          status: "pending",
          latencyMs: null,
        });
      }
    }
    this.updateSnapshot({ probeByConnectionId: initialProbes });

    let remaining = connectionsToProbe.length;
    let probeHelloRejection: DaemonHelloRejection | null = null;
    let activationLock: Promise<void> | null = null;

    // Merge each connection result into the live snapshot map so a slow probe on another
    // connection cannot overwrite a fresher sample (e.g. from refreshActiveLatency) on the active one.
    const publishConnectionProbe = (connectionId: string, probe: ConnectionProbeState): void => {
      if (!this.isCurrentProbeRequest(requestVersion)) {
        return;
      }
      this.setConnectionProbe(connectionId, probe);
    };

    const maybeActivateFirstAvailable = async (
      connectionId: string,
      client: DaemonClient,
    ): Promise<boolean> => {
      while (this.activeConnectionNeedsActivation()) {
        if (this.snapshot.client === client) {
          return false;
        }
        if (!activationLock) {
          activationLock = this.switchToConnection({
            connectionId,
            expectedProbeVersion: requestVersion,
            existingClient: client,
          }).finally(() => {
            activationLock = null;
          });
          await activationLock;
          return (
            this.snapshot.activeConnectionId === connectionId && this.snapshot.client === client
          );
        }
        await activationLock;
      }
      return false;
    };

    const finalizeProbeCycle = async (): Promise<void> => {
      if (remaining > 0 || !this.isCurrentProbeRequest(requestVersion)) {
        return;
      }

      const probeByConnectionId = new Map(this.snapshot.probeByConnectionId);
      const currentActiveConnectionId = this.snapshot.activeConnectionId;
      if (currentActiveConnectionId) {
        this.reconcileActiveProbeWithClient(currentActiveConnectionId, probeByConnectionId);
      }
      const activeProbe = currentActiveConnectionId
        ? probeByConnectionId.get(currentActiveConnectionId)
        : null;

      const activeConnection = findConnectionById(this.host, currentActiveConnectionId);
      if (!currentActiveConnectionId || !this.snapshot.client || !activeConnection) {
        const nextConnectionId = selectBestConnection({
          candidates: buildConnectionCandidates(this.host),
          probeByConnectionId,
          preferredConnectionId: this.host.preferredConnectionId,
        });
        // A probe that finishes after the active client was refused must keep that refusal; the
        // refused route is not probed again, so the cycle itself sees nothing to report.
        const refusal = probeHelloRejection ?? this.snapshot.helloRejection ?? null;
        if (nextConnectionId) {
          await this.switchToConnection({
            connectionId: nextConnectionId,
            expectedProbeVersion: requestVersion,
          });
        } else if (refusal) {
          if (refusal.reason === "password_required" || refusal.reason === "incorrect_password") {
            revokeHostAccessGrant(this.host.serverId);
          }
          const message = createHelloRejectedError(refusal).message;
          this.applyConnectionEvent({ type: "connect_failed", message });
          this.updateSnapshot({
            ...toSnapshotConnectionPatch(this.connectionMachineState, this.connectionEpoch),
            helloRejection: refusal,
          });
        } else {
          // Startup can finish with every route unavailable before any client
          // is activated. Report that outcome while retaining scheduled probes.
          this.applyConnectionEvent({ type: "probes_unavailable" });
          this.updateSnapshot({
            ...toSnapshotConnectionPatch(this.connectionMachineState, this.connectionEpoch),
          });
        }
        return;
      }

      if (this.isConnectionUnavailable(currentActiveConnectionId, activeProbe)) {
        const nextConnectionId = selectBestConnection({
          candidates: buildConnectionCandidates(this.host),
          probeByConnectionId,
          preferredConnectionId: this.host.preferredConnectionId,
        });
        if (
          nextConnectionId &&
          (nextConnectionId !== currentActiveConnectionId || this.activeConnectionNeedsActivation())
        ) {
          await this.switchToConnection({
            connectionId: nextConnectionId,
            expectedProbeVersion: requestVersion,
          });
        }
        this.resetSwitchCandidate();
        return;
      }

      const sampledCandidates = connectionsToProbe.filter(
        (connection) => connection.id !== currentActiveConnectionId,
      );
      if (sampledCandidates.length === 0) {
        // An active-only tick carries no evidence about any candidate.
        return;
      }

      await this.evaluateOnlineRouteSwitch({
        activeConnection,
        sampledCandidates,
        probeByConnectionId,
        requestVersion,
      });
    };

    await new Promise<void>((resolve) => {
      const settleProbe = (): void => {
        remaining -= 1;
        void finalizeProbeCycle().finally(() => {
          if (remaining === 0) {
            resolve();
          }
        });
      };

      for (const connection of connectionsToProbe) {
        void (async () => {
          let connectedClient: DaemonClient | null = null;
          let shouldCloseClient = false;
          try {
            const storedActiveClient =
              this.snapshot.activeConnectionId === connection.id ? this.snapshot.client : null;
            // A terminally closed client must be replaced by a fresh probe,
            // never reused: reusing it keeps the snapshot pinned to a dead
            // socket while discarding every healthy probe.
            const activeClient =
              storedActiveClient && storedActiveClient.getConnectionState().status !== "disposed"
                ? storedActiveClient
                : null;

            if (activeClient) {
              connectedClient = activeClient;
            } else {
              const { client, serverId } = await this.deps.connectToDaemon({
                host: this.host,
                connection,
              });
              if (serverId !== this.host.serverId) {
                if (isPlaceholderServerId(this.host.serverId) && this.onReconcileServerId) {
                  this.onReconcileServerId(this.host.serverId, serverId);
                } else {
                  await client.close().catch(() => undefined);
                  throw new Error(
                    `Connection resolved to ${serverId}, expected ${this.host.serverId}.`,
                  );
                }
              }
              connectedClient = client;
              shouldCloseClient = true;
            }

            if (!this.isCurrentProbeRequest(requestVersion)) {
              return;
            }

            const activated = await maybeActivateFirstAvailable(connection.id, connectedClient);
            shouldCloseClient = shouldCloseClient && !activated;

            if (activeClient) {
              const probe = activeConnectionProbe(activeClient);
              if (!this.isCurrentProbeRequest(requestVersion)) {
                return;
              }
              if (probe) {
                if (probe.status === "available" && probe.latencyMs !== null) {
                  this.recordActiveRttSample(probe.latencyMs, performance.now());
                }
                publishConnectionProbe(connection.id, probe);
              }
              return;
            }

            const rttMs = await connectedClient.measureLatency({ timeoutMs: 5000 });
            if (!this.isCurrentProbeRequest(requestVersion)) {
              return;
            }

            publishConnectionProbe(connection.id, availableConnectionProbe(connectedClient, rttMs));
            this.connectionQuotaBlockedUntil.delete(connection.id);
          } catch (error) {
            const blockedUntil = probeQuotaBlockedUntil({ now: performance.now(), error });
            if (blockedUntil > 0) this.connectionQuotaBlockedUntil.set(connection.id, blockedUntil);
            if (this.isCurrentProbeRequest(requestVersion)) {
              const rejection = getConnectionHelloRejection(error);
              if (rejection) {
                this.refusedConnectionIds.add(connection.id);
                probeHelloRejection = rejection;
              }
              publishConnectionProbe(connection.id, {
                status: "unavailable",
                latencyMs: null,
              });
            }
          } finally {
            if (connectedClient && shouldCloseClient) {
              await connectedClient.close().catch(() => undefined);
            }
            settleProbe();
          }
        })();
      }
    });
  }

  // Evaluates whether a healthy online connection should upgrade to a higher-priority local IPC
  // route immediately, or adaptively switch to a much faster network route after consecutive wins.
  // Adaptive switching counts fresh comparisons only: a streak hit needs a candidate measured in
  // this cycle and a rolling-minimum baseline RTT from the active socket so busy ticks do not lose
  // to an idle probe, and a proportional threshold avoids flapping on jitter on high-RTT links.
  private async evaluateOnlineRouteSwitch(input: {
    activeConnection: HostConnection;
    sampledCandidates: readonly HostConnection[];
    probeByConnectionId: Map<string, ConnectionProbeState>;
    requestVersion: number;
  }): Promise<void> {
    const { activeConnection, sampledCandidates, probeByConnectionId, requestVersion } = input;
    const priorityUpgradeId = selectPriorityUpgradeConnection({
      activeConnection,
      candidates: sampledCandidates,
      probeByConnectionId,
      preferredConnectionId: this.host.preferredConnectionId,
    });
    if (priorityUpgradeId) {
      this.resetSwitchCandidate();
      await this.switchToConnection({
        connectionId: priorityUpgradeId,
        expectedProbeVersion: requestVersion,
        keepActiveUntilConnected: true,
      });
      if (
        this.isCurrentProbeRequest(requestVersion) &&
        this.snapshot.activeConnectionId !== priorityUpgradeId
      ) {
        this.advanceInactiveOnlineProbeBackoff();
      }
      return;
    }

    if (isLocalIpcConnection(activeConnection)) {
      // Never adaptively downgrade a healthy local IPC session to a network route.
      this.resetSwitchCandidate();
      this.advanceInactiveOnlineProbeBackoff();
      return;
    }

    const activeRttMs = this.currentActiveSocketBaselineRttMs(performance.now());
    if (activeRttMs === null) {
      return;
    }

    // The active side of the comparison is the live socket's heartbeat RTT, and the others are
    // only the connections sampled this cycle; neither may come from the cached probe map.
    const observedScopes = new Map([
      [activeConnection.id, resolveActiveConnectionScope(toActiveConnection(activeConnection))],
    ]);
    if (this.snapshot.activeConnection) {
      observedScopes.set(
        activeConnection.id,
        resolveActiveConnectionScope(this.snapshot.activeConnection),
      );
    }
    const freshProbes = new Map<string, ConnectionProbeState>();
    for (const connection of sampledCandidates) {
      const probe = probeByConnectionId.get(connection.id);
      if (probe) freshProbes.set(connection.id, probe);
    }
    freshProbes.set(activeConnection.id, { status: "available", latencyMs: activeRttMs });
    const bestId = selectConnectionUpgrade({
      candidates: buildConnectionCandidates(this.host),
      probeByConnectionId: freshProbes,
      observedScopes,
      activeConnectionId: activeConnection.id,
      minimumLatencyImprovementMs: Math.max(
        ADAPTIVE_SWITCH_THRESHOLD_MS,
        activeRttMs * ADAPTIVE_SWITCH_MIN_IMPROVEMENT_RATIO,
      ),
    });
    if (!bestId) {
      this.resetSwitchCandidate();
      this.advanceInactiveOnlineProbeBackoff();
      return;
    }

    this.resetInactiveOnlineProbeBackoff();
    if (this.switchCandidateConnectionId === bestId) {
      this.switchCandidateHitCount += 1;
    } else {
      this.switchCandidateConnectionId = bestId;
      this.switchCandidateHitCount = 1;
    }

    const upgradesToLocal =
      observedScopes.get(activeConnection.id) !== "local" &&
      isAvailableLocalProbe(probeByConnectionId.get(bestId));
    if (upgradesToLocal || this.switchCandidateHitCount >= ADAPTIVE_SWITCH_CONSECUTIVE_PROBES) {
      this.resetSwitchCandidate();
      await this.switchToConnection({
        connectionId: bestId,
        expectedProbeVersion: requestVersion,
        keepActiveUntilConnected: true,
      });
    }
  }

  // The client clears its heartbeat RTT when a socket connects, so a connected client's RTT
  // describes the socket in use right now; a reconnecting client still carries the old one.
  private currentActiveSocketRttMs(): number | null {
    const client = this.snapshot.client;
    if (!client || client.getConnectionState().status !== "connected") return null;
    return client.getLastLivenessRttMs();
  }

  private recordActiveRttSample(rttMs: number, now: number): void {
    this.activeRttSamples = this.activeRttSamples.filter(
      (sample) => now - sample.at <= ACTIVE_RTT_WINDOW_MS,
    );
    this.activeRttSamples.push({ at: now, rttMs });
  }

  private clearActiveRttSamples(): void {
    this.activeRttSamples = [];
  }

  private currentActiveSocketBaselineRttMs(now: number): number | null {
    const currentRttMs = this.currentActiveSocketRttMs();
    if (currentRttMs === null) return null;
    this.recordActiveRttSample(currentRttMs, now);
    let baseline = this.activeRttSamples[0]!.rttMs;
    for (const sample of this.activeRttSamples) {
      if (sample.rttMs < baseline) baseline = sample.rttMs;
    }
    return baseline;
  }

  private inactiveOnlineProbeIntervalMs(): number {
    return Math.min(
      PROBE_INACTIVE_WHILE_ONLINE_INITIAL_MS * 2 ** this.inactiveOnlineProbeBackoffStep,
      PROBE_INACTIVE_WHILE_ONLINE_MAX_MS,
    );
  }

  private advanceInactiveOnlineProbeBackoff(): void {
    if (this.inactiveOnlineProbeIntervalMs() < PROBE_INACTIVE_WHILE_ONLINE_MAX_MS) {
      this.inactiveOnlineProbeBackoffStep += 1;
    }
  }

  private resetInactiveOnlineProbeBackoff(): void {
    this.inactiveOnlineProbeBackoffStep = 0;
  }

  private resetSwitchCandidate(): void {
    this.switchCandidateConnectionId = null;
    this.switchCandidateHitCount = 0;
  }

  // The active connection is probed through its own client, which may still be
  // reconnecting when the probe starts. A verdict taken then is stale if the client
  // has since connected, so the decision uses the client's current state.
  private reconcileActiveProbeWithClient(
    connectionId: string,
    probeByConnectionId: Map<string, ConnectionProbeState>,
  ): void {
    if (probeByConnectionId.get(connectionId)?.status !== "unavailable") return;
    if (this.refusedConnectionIds.has(connectionId)) return;
    const client = this.snapshot.client;
    if (!client || client.getConnectionState().status !== "connected") return;
    const rttMs = client.getLastLivenessRttMs();
    probeByConnectionId.set(
      connectionId,
      rttMs === null
        ? { status: "pending", latencyMs: null }
        : { status: "available", latencyMs: rttMs },
    );
    this.updateSnapshot({ probeByConnectionId: new Map(probeByConnectionId) });
  }

  private isConnectionUnavailable(
    connectionId: string,
    probe: ConnectionProbeState | null | undefined,
  ): boolean {
    return probe?.status === "unavailable" || this.refusedConnectionIds.has(connectionId);
  }

  private beginInitialConnectionAttempt(): void {
    if (
      this.initialConnectionWarningDeadline !== null &&
      Date.now() >= this.initialConnectionWarningDeadline
    ) {
      this.updateSnapshot({ isInitialConnectionPending: false });
      return;
    }
    if (!this.snapshot.isInitialConnectionPending || this.initialConnectionWarningTimer !== null) {
      return;
    }
    this.initialConnectionWarningDeadline = Date.now() + INITIAL_CONNECTION_GRACE_MS;
    this.initialConnectionWarningTimer = setTimeout(() => {
      this.clearInitialConnectionWarningTimer();
      this.updateSnapshot({ isInitialConnectionPending: false });
    }, INITIAL_CONNECTION_GRACE_MS);
  }

  private clearInitialConnectionWarningTimer(): void {
    if (this.initialConnectionWarningTimer !== null) {
      clearTimeout(this.initialConnectionWarningTimer);
      this.initialConnectionWarningTimer = null;
    }
    this.initialConnectionWarningDeadline = null;
  }

  private updateSnapshot(patch: HostRuntimeSnapshotPatch): void {
    if (
      patch.connectionStatus === "online" ||
      (this.initialConnectionWarningDeadline !== null &&
        Date.now() >= this.initialConnectionWarningDeadline)
    ) {
      this.clearInitialConnectionWarningTimer();
      patch = { ...patch, isInitialConnectionPending: false };
    }
    if (
      (patch.client !== undefined && patch.client !== this.snapshot.client) ||
      (patch.connectionStatus !== undefined && patch.connectionStatus !== "online")
    ) {
      this.connectionVerification = null;
      patch = { ...patch, isCheckingConnection: false };
    }
    const client = patch.client === undefined ? this.snapshot.client : patch.client;
    const route = client?.getConnectionRoute?.();
    if (route && (patch.connectionStatus ?? this.snapshot.connectionStatus) === "online") {
      patch = {
        ...patch,
        activeConnection:
          route.type === "relay"
            ? { ...route, type: "relay", display: "relay" }
            : { ...route, type: "directTcp", display: route.endpoint },
      };
    }
    const preservedPatch: HostRuntimeSnapshotPatch = { ...patch };
    if ("helloRejection" in patch) {
      // Amble surfaces and failover decisions read the password refusal on its own.
      const reason = patch.helloRejection?.reason;
      preservedPatch.authFailureReason =
        reason === "password_required" || reason === "incorrect_password" ? reason : null;
    }
    if (
      "helloRejection" in patch &&
      patch.helloRejection !== null &&
      patch.helloRejection !== undefined &&
      !equal(this.snapshot.helloRejection, patch.helloRejection)
    ) {
      preservedPatch.helloRejectionEpisode = (this.snapshot.helloRejectionEpisode ?? 0) + 1;
    }
    if (patch.connectionStatus !== undefined && isSettledConnectionStatus(patch.connectionStatus)) {
      preservedPatch.hasEverSettledConnection = true;
    }
    let hasChanged = this.host.serverId !== this.snapshot.serverId;
    for (const key of Object.keys(preservedPatch) as (keyof HostRuntimeSnapshotPatch)[]) {
      const incomingValue = preservedPatch[key];
      if (equal(this.snapshot[key], incomingValue)) {
        setSnapshotPatchField(preservedPatch, key, this.snapshot[key]);
        continue;
      }
      hasChanged = true;
    }
    if (!hasChanged) {
      return;
    }
    this.snapshot = {
      ...this.snapshot,
      ...preservedPatch,
      serverId: this.host.serverId,
    };
    for (const listener of this.listeners) {
      listener();
    }
  }

  private applyConnectionEvent(event: HostRuntimeConnectionMachineEvent): void {
    const previousState = this.connectionMachineState;
    const nextState = nextConnectionMachineState({
      state: previousState,
      event,
    });
    if (previousState.tag !== "online" && nextState.tag === "online") {
      this.connectionEpoch += 1;
    }
    this.connectionMachineState = nextState;
    this.logConnectionTransition({
      from: previousState.tag,
      to: nextState.tag,
      event,
    });
  }

  private logConnectionTransition(input: {
    from: HostRuntimeConnectionMachineState["tag"];
    to: HostRuntimeConnectionMachineState["tag"];
    event: HostRuntimeConnectionMachineEvent;
  }): void {
    watchdog?.record("host.transition", {
      host: this.host.serverId,
      from: input.from,
      to: input.to,
      event: input.event.type,
      epoch: String(this.connectionEpoch),
    });
  }

  private trackConnectionFirstSeen(): void {
    const now = performance.now();
    const currentIds = new Set(this.host.connections.map((c) => c.id));
    for (const id of this.connectionFirstSeenAt.keys()) {
      if (!currentIds.has(id)) {
        this.connectionFirstSeenAt.delete(id);
        this.connectionLastProbedAt.delete(id);
      }
    }
    for (const connection of this.host.connections) {
      if (!this.connectionFirstSeenAt.has(connection.id)) {
        this.connectionFirstSeenAt.set(connection.id, now);
      }
    }
  }

  private isCurrentHostUpdate(version: number): boolean {
    return version === this.hostUpdateVersion;
  }

  private isCurrentSwitchRequest(version: number): boolean {
    return version === this.switchRequestVersion;
  }

  private isCurrentProbeRequest(version: number): boolean {
    return version === this.probeRequestVersion;
  }

  private activeConnectionNeedsActivation(): boolean {
    if (!this.snapshot.activeConnectionId) {
      return true;
    }
    const client = this.snapshot.client;
    if (!client) {
      return true;
    }
    // A terminally closed client must never be retained: probes would keep
    // reusing it and recovery switches would keep skipping it.
    if (client.getConnectionState().status === "disposed") {
      return true;
    }
    return this.snapshot.connectionStatus === "error";
  }

  private shouldRetainActiveClientForConnection(connectionId: string): boolean {
    if (this.snapshot.activeConnectionId !== connectionId) {
      return false;
    }
    const client = this.snapshot.client;
    if (!client || client.getConnectionState().status === "disposed") {
      return false;
    }
    // While the active client is still settling, connected, or reconnecting on
    // its own, recreating it is pure churn: the daemon sees a fresh stable-id
    // hello that resumes the same session, then a client-initiated close.
    return (
      this.snapshot.connectionStatus === "online" ||
      this.snapshot.connectionStatus === "connecting" ||
      this.snapshot.connectionStatus === "offline"
    );
  }

  private canProceedForProbe(expectedProbeVersion: number | undefined): boolean {
    if (expectedProbeVersion === undefined) {
      return true;
    }
    return this.isCurrentProbeRequest(expectedProbeVersion);
  }

  private async abortSwitchWithClient(client: DaemonClient | undefined): Promise<void> {
    if (client) {
      await client.close().catch(() => undefined);
    }
  }

  private isSwitchStillValid(requestVersion: number, expectedProbeVersion?: number): boolean {
    return (
      this.isCurrentSwitchRequest(requestVersion) && this.canProceedForProbe(expectedProbeVersion)
    );
  }

  private async resolveClientIdForSwitch(args: {
    existingClient: DaemonClient | undefined;
    requestVersion: number;
  }): Promise<string | null> {
    try {
      return await this.resolveClientId();
    } catch (error) {
      await this.abortSwitchWithClient(args.existingClient);
      if (!this.isCurrentSwitchRequest(args.requestVersion)) {
        return null;
      }
      const message = toErrorMessage(error);
      this.applyConnectionEvent({
        type: "connect_failed",
        message: `Failed to resolve client id: ${message}`,
      });
      this.updateSnapshot({
        ...toSnapshotConnectionPatch(this.connectionMachineState, this.connectionEpoch),
      });
      return null;
    }
  }

  private async disposePreviousActiveClient(): Promise<void> {
    if (this.unsubscribeClientStatus) {
      this.unsubscribeClientStatus();
      this.unsubscribeClientStatus = null;
    }
    if (this.unsubscribeClientHandlers) {
      this.unsubscribeClientHandlers();
      this.unsubscribeClientHandlers = null;
    }
    if (this.activeClient) {
      const previousClient = this.activeClient;
      this.activeClient = null;
      await previousClient.close().catch(() => undefined);
    }
  }

  private buildAgentDirectoryStatusPatch(): Partial<HostRuntimeSnapshotPatch> {
    if (this.snapshot.hasEverLoadedAgentDirectory) return {};
    const tag = this.connectionMachineState.tag;
    if (tag === "connecting" || tag === "online") {
      return { agentDirectoryStatus: "initial_loading", agentDirectoryError: null };
    }
    if (tag === "error") {
      return {
        agentDirectoryStatus: "error_before_first_success",
        agentDirectoryError: this.connectionMachineState.message,
      };
    }
    return { agentDirectoryStatus: "idle", agentDirectoryError: null };
  }

  private async switchToConnection(input: {
    connectionId: string;
    expectedProbeVersion?: number;
    existingClient?: DaemonClient;
    force?: boolean;
    keepActiveUntilConnected?: boolean;
  }): Promise<void> {
    const { connectionId, expectedProbeVersion, existingClient, force } = input;
    if (!this.canProceedForProbe(expectedProbeVersion)) {
      await this.abortSwitchWithClient(existingClient);
      return;
    }
    const connection = findConnectionById(this.host, connectionId);
    if (!connection) {
      await this.abortSwitchWithClient(existingClient);
      return;
    }
    // Idempotent adopt: a healthy or still-settling client that already serves
    // this connection is kept. Probe-driven switches must not dispose it —
    // that close/recreate is the reconnect loop. Only an explicit switch
    // (connection params changed, user action) forces recreation, and adopting
    // a probe client always proceeds.
    if (!existingClient && !force && this.shouldRetainActiveClientForConnection(connectionId)) {
      return;
    }
    const requestVersion = ++this.switchRequestVersion;

    this.beginInitialConnectionAttempt();

    const clientId = await this.resolveClientIdForSwitch({ existingClient, requestVersion });
    if (clientId === null) return;

    if (!this.isSwitchStillValid(requestVersion, expectedProbeVersion)) {
      await this.abortSwitchWithClient(existingClient);
      return;
    }

    const makeBeforeBreak =
      Boolean(input.keepActiveUntilConnected) &&
      !existingClient &&
      this.activeClient !== null &&
      this.connectionMachineState.tag === "online";

    const nextGeneration = this.snapshot.clientGeneration + 1;
    if (makeBeforeBreak) {
      await this.switchToConnectionMakeBeforeBreak({
        connection,
        clientId,
        nextGeneration,
        requestVersion,
        expectedProbeVersion,
      });
      return;
    }

    await this.disposePreviousActiveClient();

    if (!this.isSwitchStillValid(requestVersion, expectedProbeVersion)) {
      await this.abortSwitchWithClient(existingClient);
      return;
    }

    const client =
      existingClient ??
      this.deps.createClient({
        host: this.host,
        connection,
        clientId,
        runtimeGeneration: nextGeneration,
      });
    client.setReconnectEnabled(true);

    if (!this.isSwitchStillValid(requestVersion, expectedProbeVersion)) {
      await client.close().catch(() => undefined);
      return;
    }

    this.activeClient = client;
    this.clearActiveRttSamples();
    this.resetInactiveOnlineProbeBackoff();
    this.applyConnectionEvent({
      type: "select_connection",
      connectionId: connection.id,
      connection: toActiveConnection(connection),
    });
    this.snapshot = { ...this.snapshot, clientGeneration: nextGeneration };
    // Adopt the client into the snapshot synchronously. Leaving client: null
    // until connect resolves keeps activeConnectionNeedsActivation() true, so
    // the next probe tick starts a duplicate switch that disposes this client
    // (code 1000 "Client closed") before it can go online.
    this.updateSnapshot({
      ...toSnapshotConnectionPatch(this.connectionMachineState, this.connectionEpoch),
      client,
    });

    try {
      if (!existingClient) await client.connect();
      if (!this.isCurrentSwitchRequest(requestVersion) || this.activeClient !== client) return;
      this.attachActiveClient({ client, connection });
    } catch (error) {
      await this.failActiveConnection({ client, connection, error });
    }
  }

  private async switchToConnectionMakeBeforeBreak(input: {
    connection: HostConnection;
    clientId: string;
    nextGeneration: number;
    requestVersion: number;
    expectedProbeVersion?: number;
  }): Promise<void> {
    const { connection, clientId, nextGeneration, requestVersion, expectedProbeVersion } = input;
    const replacement = this.deps.createClient({
      host: this.host,
      connection,
      clientId,
      runtimeGeneration: nextGeneration,
    });
    replacement.setReconnectEnabled(false);
    try {
      await replacement.connect();
    } catch (error) {
      const rejection = getConnectionHelloRejection(error);
      if (rejection) {
        this.refusedConnectionIds.add(connection.id);
        const probes = new Map(this.snapshot.probeByConnectionId);
        probes.set(connection.id, { status: "unavailable", latencyMs: null });
        this.updateSnapshot({ probeByConnectionId: probes });
      }
      await replacement.close().catch(() => undefined);
      return;
    }

    const resolveValidTarget = (): HostConnection | null => {
      if (!this.isSwitchStillValid(requestVersion, expectedProbeVersion)) return null;
      const saved = findConnectionById(this.host, connection.id);
      if (!saved || connectionNeedsNewClient(connection, saved, replacement)) return null;
      return saved;
    };

    if (!resolveValidTarget()) {
      await replacement.close().catch(() => undefined);
      return;
    }

    replacement.setReconnectEnabled(true);
    await this.disposePreviousActiveClient();

    const target = resolveValidTarget();
    if (!target) {
      await replacement.close().catch(() => undefined);
      return;
    }

    this.activeClient = replacement;
    this.clearActiveRttSamples();
    this.resetInactiveOnlineProbeBackoff();
    this.applyConnectionEvent({
      type: "select_connection",
      connectionId: target.id,
      connection: toActiveConnection(target),
    });
    this.snapshot = { ...this.snapshot, clientGeneration: nextGeneration };
    this.attachActiveClient({ client: replacement, connection: target });
  }

  private attachActiveClient(input: { client: DaemonClient; connection: HostConnection }): void {
    const { client, connection } = input;
    this.unsubscribeClientHandlers =
      this.deps.mountClientHandlers?.({ client, host: this.host, connection }) ?? null;
    this.unsubscribeClientStatus = client.subscribeConnectionStatus((state) => {
      if (this.activeClient !== client) return;
      if (
        isHostAccessEnded({
          authFailureReason: client.authFailureReason,
          disconnectReason: state.status === "disconnected" ? state.reason : null,
          lastError: state.status === "disconnected" ? client.lastError : null,
        })
      ) {
        revokeHostAccessGrant(this.host.serverId);
      }
      const clientRejection =
        client.helloRejection ??
        (client.authFailureReason
          ? normalizeHelloRejection({ reason: client.authFailureReason, accepts: ["password"] })
          : null);
      if (clientRejection) {
        void this.failActiveConnection({
          client,
          connection,
          error: createHelloRejectedError(clientRejection),
        });
        return;
      }
      if (state.status === "connected") this.learnRelaySecurity(client, connection.id);
      // Switch evidence belongs to the socket it was measured against.
      if (state.status !== "connected") {
        this.resetSwitchCandidate();
        this.clearActiveRttSamples();
        this.resetInactiveOnlineProbeBackoff();
      }
      this.applyConnectionEvent({ type: "client_state", state, lastError: client.lastError });
      this.updateSnapshot({
        ...toSnapshotConnectionPatch(this.connectionMachineState, this.connectionEpoch),
        ...this.buildAgentDirectoryStatusPatch(),
        client,
        helloRejection: null,
      });
    });
  }

  private async failActiveConnection(input: {
    client: DaemonClient;
    connection: HostConnection;
    error: unknown;
  }): Promise<void> {
    const { client, connection, error } = input;
    if (this.activeClient !== client) return;
    this.activeClient = null;
    const rejection = getConnectionHelloRejection(error);
    if (rejection) this.refusedConnectionIds.add(connection.id);
    if (getConnectionAuthFailureReason(error)) revokeHostAccessGrant(this.host.serverId);
    this.unsubscribeClientStatus?.();
    this.unsubscribeClientStatus = null;
    this.unsubscribeClientHandlers?.();
    this.unsubscribeClientHandlers = null;
    client.setReconnectEnabled(false);
    this.applyConnectionEvent({ type: "connect_failed", message: toErrorMessage(error) });
    this.updateSnapshot({
      ...toSnapshotConnectionPatch(this.connectionMachineState, this.connectionEpoch),
      client: null,
      helloRejection: rejection,
    });
    if (rejection) {
      const probes = new Map(this.snapshot.probeByConnectionId);
      probes.set(connection.id, { status: "unavailable", latencyMs: null });
      this.updateSnapshot({ probeByConnectionId: probes });
      for (const candidate of this.host.connections) {
        if (!this.refusedConnectionIds.has(candidate.id)) {
          this.connectionLastProbedAt.delete(candidate.id);
        }
      }
    }
    try {
      await client.close();
    } catch {
      /* Preserve the compatibility/connection error. */
    }
    if (
      rejection &&
      this.host.connections.some((candidate) => !this.refusedConnectionIds.has(candidate.id))
    ) {
      void this.runProbeCycleNow();
    }
  }

  // The active client is the one place every connection path meets: clients
  // created here and probe clients adopted from `connectToDaemon` both land in
  // `switchToConnection`. A protected handshake observed here becomes the
  // persisted pin for that daemon identity.
  private learnRelaySecurity(client: DaemonClient, connectionId: string): void {
    const connection = findConnectionById(this.host, connectionId);
    if (
      connection?.type !== "relay" ||
      connection.minimumSecurityMode === "protected" ||
      client.relaySecurityFloor !== "protected"
    ) {
      return;
    }
    this.onRelayProtectedSecurityNegotiated?.({
      serverId: this.host.serverId,
      daemonPublicKeyB64: connection.daemonPublicKeyB64,
    });
  }

  adoptReconciledServerId(newServerId: string): void {
    this.host = { ...this.host, serverId: newServerId };
    this.snapshot = { ...this.snapshot, serverId: newServerId };
    for (const listener of this.listeners) {
      listener();
    }
  }

  private resolveClientId(): Promise<string> {
    if (!this.clientIdPromise) {
      this.clientIdPromise = this.deps.getClientId().then((value) => {
        this.clientIdHash = hashForLog(value);
        return value;
      });
    }
    return this.clientIdPromise;
  }
}

const REGISTRY_STORAGE_KEY = "@amble:daemon-registry";
/**
 * Replace only the relay route that belongs to the repaired account identity.
 * Manual sockets, SSH routes and other paired relays keep their saved order and
 * the preferred route survives when it was not the one replaced.
 */
async function assertAccountPairable(
  previous: HostProfile,
  daemonPublicKeyB64: string,
): Promise<void> {
  // A pairing made by invitation is the person's own; the account never replaces it.
  if (!previous.accountPaired) {
    const paired = await listSavedOwnerConnections();
    if (paired.some((entry) => entry.serverId === previous.serverId))
      throw new Error("OWNER_ACCOUNT_REPAIR_UNAVAILABLE");
  }
  if (!acceptsAccountKey(previous, daemonPublicKeyB64)) throw new Error("OWNER_IDENTITY_DENIED");
}

function repairAccountHostProfile(host: HostProfile, connection: HostConnection): HostProfile {
  const connections: HostConnection[] = [];
  let replaced = false;
  for (const existing of host.connections) {
    const sameRelay =
      existing.type === "relay" &&
      connection.type === "relay" &&
      existing.daemonPublicKeyB64 === connection.daemonPublicKeyB64;
    if (!sameRelay) {
      connections.push(existing);
      continue;
    }
    if (!replaced) {
      connections.push(connection);
      replaced = true;
    }
  }
  if (!replaced) connections.unshift(connection);
  const preferredConnectionId =
    host.preferredConnectionId &&
    connections.some((candidate) => candidate.id === host.preferredConnectionId)
      ? host.preferredConnectionId
      : connection.id;
  return {
    ...host,
    accountPaired: true,
    connections,
    preferredConnectionId,
    updatedAt: new Date().toISOString(),
  };
}
function connectionFromSavedOwnerOffer(offer: OwnerConnectionOffer): HostConnection {
  if ("kind" in offer) {
    const endpoint = `${offer.endpoint.address}:${offer.endpoint.port}`;
    return {
      id: `owner-lan:${endpoint}`,
      type: "directTcp",
      endpoint,
      ownerLan: true,
      useTls: false,
    };
  }
  const endpoint = normalizeHostPort(offer.relayEndpoint);
  return {
    id: offer.relayUseTls ? `relay:wss:${endpoint}` : `relay:${endpoint}`,
    type: "relay",
    relayEndpoint: endpoint,
    useTls: offer.relayUseTls,
    daemonPublicKeyB64: offer.daemonPublicKeyB64,
  };
}
// Modified by Amble: automatic local connection follows the isolated product default.
import { DEFAULT_DAEMON_PORT, relayRequiresPaidPlan } from "@getpaseo/protocol/daemon-endpoints";
const LOCALHOST_FALLBACK_ENDPOINT = `localhost:${DEFAULT_DAEMON_PORT}`;
const DEFAULT_LOCALHOST_BOOTSTRAP_TIMEOUT_MS = 2500;
const DEFAULT_PASSWORD_SUBMIT_TIMEOUT_MS = 10_000;
const E2E_STORAGE_KEY = "@paseo:e2e";
const INITIAL_DAEMON_CONNECTION_HINT_GLOBAL_KEY = "__PASEO_INITIAL_DAEMON_CONNECTION__";

export interface InitialDaemonConnectionHint {
  listen: string;
  useTls?: boolean;
}

const InitialDaemonConnectionHintSchema: z.ZodType<InitialDaemonConnectionHint> = z.object({
  listen: z.string().trim().min(1),
  useTls: z.boolean().optional().default(false),
});

export function readInitialDaemonConnectionHint(input?: {
  isWebRuntime?: boolean;
}): InitialDaemonConnectionHint | null {
  const isWebRuntime = input?.isWebRuntime ?? isWeb;
  if (!isWebRuntime || typeof globalThis === "undefined") {
    return null;
  }
  const result = InitialDaemonConnectionHintSchema.safeParse(
    Reflect.get(globalThis, INITIAL_DAEMON_CONNECTION_HINT_GLOBAL_KEY),
  );
  return result.success ? result.data : null;
}

function readConfiguredLocalDaemonOverride(): string | null {
  const value = process.env.EXPO_PUBLIC_LOCAL_DAEMON?.trim();
  return previewTestEndpoint({
    enabled: isWeb && process.env.EXPO_PUBLIC_AMBLE_TEST_HOST_BRIDGE === "1",
    metroPort: process.env.EXPO_PUBLIC_AMBLE_TEST_METRO_PORT,
    location: isWeb && typeof window !== "undefined" ? window.location : undefined,
    override: value && value.length > 0 ? value : null,
  });
}

function parseOfferConnectionUrl(input: string): { offer: ConnectionOffer; password?: string } {
  if (input.trim().startsWith("relay://") || input.includes("#connect=")) {
    return parseRelayConnectionUri(input);
  }
  const marker = "#offer=";
  const idx = input.indexOf(marker);
  if (idx === -1) throw new Error("Missing #offer= fragment");
  const encoded = input.slice(idx + marker.length).trim();
  if (!encoded) throw new Error("Offer payload is empty");
  const payload = decodeOfferFragmentPayload(encoded);
  return { offer: ConnectionOfferSchema.parse(payload) };
}

export function hasConfiguredLocalDaemonOverride(): boolean {
  return readConfiguredLocalDaemonOverride() !== null;
}

type ListedComputer = Pick<HostProfile, "hostname" | "platform">;

/**
 * An admitted computer may not be reachable yet, so the name and platform the account lists it
 * by are what show until it is. Admission without them keeps what this device already knew.
 */
function admittedDisplayMetadata(
  listed: ListedComputer | undefined,
  previous: HostProfile | undefined,
): ListedComputer {
  return {
    hostname: listed?.hostname?.trim() || previous?.hostname || null,
    platform: listed?.platform ?? previous?.platform ?? null,
  };
}

function isPlaceholderServerId(serverId: string): boolean {
  return serverId.startsWith("local:");
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitWithTimeout(promise: Promise<unknown>, timeoutMs: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    await Promise.race([
      promise,
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== null) {
      clearTimeout(timer);
    }
  }
}

function rekeyMap<V>(map: Map<string, V>, oldKey: string, newKey: string): void {
  const value = map.get(oldKey);
  if (value === undefined) {
    return;
  }
  map.delete(oldKey);
  map.set(newKey, value);
}

interface AgentDirectoryRefreshInput {
  serverId: string;
  filter?: FetchAgentsOptions["filter"];
  subscribe?: FetchAgentsOptions["subscribe"];
  page?: FetchAgentsOptions["page"];
}

export class HostRuntimeStore {
  private readonly enrollments = new Set<string>();
  private readonly ownerAuthorityRevisions = new Map<string, number>();
  private readonly manualEnrollments = new Set<Promise<HostProfile>>();
  private accountCleanupPersistence: Promise<void> | null = null;
  private controllers = new Map<string, HostRuntimeController>();
  private hostObservations = new Map<
    string,
    { client: DaemonClient; observation: OwnedSubscription<HostDirectory>; unsubscribe: () => void }
  >();
  private fleetDirectoryDemand = new Map<string, () => void>();
  private serverListeners = new Map<string, Set<() => void>>();
  private globalListeners = new Set<() => void>();
  private hostListListeners = new Set<() => void>();
  private version = 0;
  private hostListVersion = 0;
  private hostRegistryLoaded = false;
  private hosts: HostProfile[] = [];
  /** Entries and connections this version cannot read; they stay stored when a host is saved. */
  private unreadableHosts: UnreadableHostEntries = { hosts: [], connectionsByServerId: new Map() };
  private hostRegistryStorageUnreadable = false;
  private hostRegistryWasMissing = false;
  private hostAppearanceMutationTail: Promise<void> = Promise.resolve();
  private hostRegistryStatus: HostRegistryStatus = "loading";
  private deps: HostRuntimeControllerDeps;
  private lastConnectionStatusByServer = new Map<string, HostRuntimeConnectionStatus>();
  private lastOnlineEpochByServer = new Map<string, number>();
  private connectionStatusStartedAtByServer = new Map<string, number>();
  private readonly queueDeviceName = configureDeviceName((serverId) =>
    this.getHosts().find((host) => host.serverId === serverId),
  );
  private readonly restoredHeld = restoreHeld()
    .then(() => this.heldMessages.flushAll())
    .catch((error: unknown) => console.warn("[held-queue] Could not restore messages", error));
  private readonly heldMessages = createHeldDelivery(
    createHeldPorts({
      isOnline: (serverId) =>
        this.controllers.get(serverId)?.getSnapshot().connectionStatus === "online",
      acceptAgent: (serverId, agent) => {
        this.tryAcceptAgentSnapshot(serverId, normalizeAgentSnapshot(agent, serverId));
      },
    }),
  );
  private directorySyncByServer = new Map<string, DirectorySync>();
  private nextCancellationRequestId = 0;
  private timelineReplicaByServer = new Map<string, TimelineReplica>();
  private configuredOverrideBootstrapInFlight: Promise<void> | null = null;
  private bootPromise: Promise<void> | null = null;
  private appVisible: boolean | null = null;
  private storage: HostRuntimeStorage;
  private readonly automaticConnections: boolean;
  private replicaCache: ReplicaCache;
  private readonly revokePushNotifications: typeof revokePushNotifications;
  private readonly hostConfirmations = new HostConfirmations();
  private readonly onHostTrustReset: (serverId: string) => void;
  private readonly agentArchiveReconciler: AgentArchiveReconciler;
  private readonly beforeUnloadCleanup: (() => void) | null;

  constructor(input?: {
    deps?: HostRuntimeControllerDeps;
    controllerClientAdapters?: Pick<
      HostRuntimeControllerDeps,
      "createClient" | "connectToDaemon" | "getClientId"
    >;
    /** Embedded clients supply explicit admitted connections, never localhost discovery. */
    automaticConnections?: boolean;
    storage?: HostRuntimeStorage;
    replicaRowStore?: ReplicaRowStore;
    revokePushNotifications?: typeof revokePushNotifications;
    onHostTrustReset?: (serverId: string) => void;
  }) {
    this.deps = input?.deps ?? {
      ...createDefaultDeps(),
      ...input?.controllerClientAdapters,
    };
    this.automaticConnections = input?.automaticConnections ?? true;
    this.storage = input?.storage ?? AsyncStorage;
    this.replicaCache = new ReplicaCache(input?.replicaRowStore ?? createReplicaRowStore());
    this.revokePushNotifications = input?.revokePushNotifications ?? revokePushNotifications;
    this.onHostTrustReset =
      input?.onHostTrustReset ?? ((serverId) => pluginExecutionApprovals.clearHost(serverId));
    this.agentArchiveReconciler = createAgentArchiveReconciler({
      getDirectory: (serverId) => this.directorySyncByServer.get(serverId),
      getClient: (serverId) => this.getClient(serverId),
      isConnected: (serverId) => isHostRuntimeConnected(this.getSnapshot(serverId)),
      getServerInfo: (serverId) =>
        useSessionStore.getState().sessions[serverId]?.serverInfo ??
        this.getClient(serverId)?.getLastServerInfoMessage(),
      refreshDirectory: (serverId) => this.refreshDirectoryForPendingArchives(serverId),
      onConverged: (serverId) => {
        void queryClient.invalidateQueries({ queryKey: agentHistoryQueryKey(serverId) });
        void queryClient.invalidateQueries({ queryKey: allAgentHistoryQueryRootKey() });
      },
    });
    if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
      const handleBeforeUnload = () => {
        this.agentArchiveReconciler.flush();
      };
      window.addEventListener("beforeunload", handleBeforeUnload);
      this.beforeUnloadCleanup = () => {
        window.removeEventListener("beforeunload", handleBeforeUnload);
      };
    } else {
      this.beforeUnloadCleanup = null;
    }
  }

  // --- Host registry ---

  getHosts(): HostProfile[] {
    return this.hosts;
  }

  getHostRegistryStatus(): HostRegistryStatus {
    return this.hostRegistryStatus;
  }

  subscribeHostList(listener: () => void): () => void {
    this.hostListListeners.add(listener);
    return () => {
      this.hostListListeners.delete(listener);
    };
  }

  getHostListVersion(): number {
    return this.hostListVersion;
  }

  isHostRegistryLoaded(): boolean {
    return this.hostRegistryLoaded;
  }

  boot(): Promise<void> {
    if (!this.bootPromise) {
      this.bootPromise = this.runBoot();
    }
    return this.bootPromise;
  }

  private async runBoot(): Promise<void> {
    const override = readConfiguredLocalDaemonOverride();
    await this.ensureRegistryLoaded();
    if (!this.automaticConnections) {
      this.markHostRegistryLoaded();
      return;
    }
    await this.restoreRegistryFromSavedPairings();
    this.markHostRegistryLoaded();
    if (this.hostRegistryStorageUnreadable) return;

    let isE2E: string | null = null;
    try {
      isE2E = await readValidatedString(this.storage, E2E_STORAGE_KEY, z.string().min(1));
    } catch {
      return;
    }
    if (isE2E) {
      return;
    }

    if (shouldUseDesktopDaemon()) {
      if (override && isPreviewTestEndpoint(override)) {
        this.bootstrapConfiguredOverride(override);
      }
      return;
    }

    const initialHint = this.deps.readInitialConnectionHint
      ? this.deps.readInitialConnectionHint()
      : readInitialDaemonConnectionHint();
    if (initialHint) {
      const bootstrapped = await this.bootstrapInitialConnectionHint(initialHint);
      if (bootstrapped) {
        return;
      }
    }

    if (override) {
      this.bootstrapConfiguredOverride(override);
    } else {
      await this.bootstrapDefaultLocalhost();
    }
  }

  private registryLoad: Promise<void> | null = null;

  /** Reads saved hosts once, so a pairing link that arrives before boot sees them. */
  private ensureRegistryLoaded(): Promise<void> {
    this.registryLoad ??= this.loadFromStorage();
    return this.registryLoad;
  }

  private async loadFromStorage(): Promise<void> {
    let shouldPersistHosts = false;
    let profiles: HostProfile[] = [];
    try {
      const raw = await this.storage.getItem(REGISTRY_STORAGE_KEY);
      this.hostRegistryWasMissing = raw === null;
      const stored = raw === null ? null : await this.parseStoredRegistry(raw);
      if (raw !== null && !stored) throw new Error("HOST_REGISTRY_INVALID");
      if (stored) {
        // An entry this build can't read skips only that host or connection, and stays stored.
        const registry = readHostRegistry(stored);
        this.unreadableHosts = registry.unreadable;
        // COMPAT(connectionPassword): added in v0.9.1, remove after 2027-03-24 with stored-password migration.
        if (registry.movedConnectionPassword) shouldPersistHosts = true;
        const readable = registry.hosts.filter((entry) => !isPlaceholderServerId(entry.serverId));
        profiles = withoutRoutesThroughOtherComputers(oneProfilePerComputer(readable));
        if (profiles !== readable) shouldPersistHosts = true;
        if (readable.length !== registry.hosts.length && !this.unreadableHosts.hosts.length) {
          shouldPersistHosts = true;
        }
      }
      // Owner-enrolled hosts connect through the owner transport; know them before any client
      // exists, or the first reachability probe takes the unauthenticated relay path.
      replaceOwnerPairedHosts(
        await listSavedOwnerConnections()
          .then((saved) => saved.map((entry) => entry.serverId))
          .catch(() => []),
      );
      // The saved registry is the owner of which computers still exist; drop cached
      // grants for computers removed while the app was closed.
      pruneHostPermissionsCache(profiles.map((profile) => profile.serverId));
      projectIconCache.setHosts(profiles.map((profile) => profile.serverId));
      await projectIconCache.restore();
      this.setHostsAndSync(profiles);
    } catch (error) {
      // A read or parse failure must never erase the only copy of saved connections.
      this.hostRegistryStorageUnreadable = true;
      console.error("[HostRuntime] Failed to load host registry from storage", error);
    } finally {
      this.hostRegistryStatus = "ready";
      this.emitHostList();
      if (shouldPersistHosts) {
        void this.persistHosts().catch((error) =>
          console.error("[HostRuntime] Failed to persist host registry", error),
        );
      }
    }
  }

  /** Recover lost routing metadata without changing the protected pairing or its authority. */
  private async restoreRegistryFromSavedPairings(): Promise<void> {
    if (this.hostRegistryStorageUnreadable) return;
    const needsLanRepair = this.hosts.some((host) =>
      host.connections.some(
        (connection) =>
          connection.type === "directTcp" &&
          !connection.ownerLan &&
          !isLoopbackDirectTcpConnection(connection),
      ),
    );
    if (!this.hostRegistryWasMissing && !needsLanRepair) return;
    try {
      const saved = await listSavedOwnerConnections();
      if (!saved.length) return;
      if (!this.hostRegistryWasMissing) {
        // COMPAT(ownerLanMarker): v0.1.5 dropped this field while loading. Keep recovery
        // through 2027-04-02; only the protected store can establish a matching route.
        const endpoints = new Map<string, string>();
        for (const entry of saved) {
          const parsed = OwnerConnectionOfferSchema.safeParse(entry.offer);
          if (parsed.success && parsed.data.serverId === entry.serverId && "kind" in parsed.data) {
            endpoints.set(
              entry.serverId,
              `${parsed.data.endpoint.address}:${parsed.data.endpoint.port}`,
            );
          }
        }
        let changed = false;
        // Read the current list after the async lookup, so a removed host stays removed.
        const repaired = this.hosts.map((host) => {
          let hostChanged = false;
          const connections = host.connections.map((connection): HostConnection => {
            if (
              connection.type !== "directTcp" ||
              connection.ownerLan ||
              isLoopbackDirectTcpConnection(connection) ||
              endpoints.get(host.serverId) !== connection.endpoint
            ) {
              return connection;
            }
            changed = hostChanged = true;
            return { ...connection, ownerLan: true };
          });
          return hostChanged ? { ...host, connections } : host;
        });
        if (changed) {
          this.setHostsAndSync(repaired);
          await this.persistHosts();
        }
        return;
      }
      const now = new Date().toISOString();
      const recovered: HostProfile[] = [];
      const seen = new Set<string>();
      for (const entry of saved) {
        const parsed = OwnerConnectionOfferSchema.safeParse(entry.offer);
        if (!parsed.success || parsed.data.serverId !== entry.serverId || seen.has(entry.serverId))
          continue;
        try {
          const connection = connectionFromSavedOwnerOffer(parsed.data);
          recovered.push({
            accountPaired: entry.accountPaired,
            serverId: entry.serverId,
            label: entry.serverId,
            hostname: null,
            platform: null,
            appearance: defaultHostAppearance(),
            lifecycle: defaultLifecycle(),
            connections: [connection],
            preferredConnectionId: connection.id,
            createdAt: now,
            updatedAt: now,
          });
          seen.add(entry.serverId);
        } catch {
          // Retain the protected pairing; one bad offer cannot hide the others.
        }
      }
      if (!recovered.length) return;
      await this.persistHosts(recovered);
      this.setHostsAndSync(recovered);
    } catch {
      // A locked credential store does not justify replacing or clearing it.
      console.warn("[HostRuntime] Saved pairing recovery unavailable");
    }
  }

  private markHostRegistryLoaded(): void {
    if (this.hostRegistryLoaded) {
      return;
    }
    this.hostRegistryLoaded = true;
    this.emitHostList();
  }

  private async bootstrapDefaultLocalhost(): Promise<void> {
    const connection = connectionFromListen(LOCALHOST_FALLBACK_ENDPOINT);
    if (!connection || registryHasConnection(this.hosts, connection)) {
      return;
    }

    try {
      await this.probeAndUpsertConnection({
        connection,
        timeoutMs: DEFAULT_LOCALHOST_BOOTSTRAP_TIMEOUT_MS,
      });
    } catch (error) {
      console.warn("[HostRuntime] bootstrap probe failed", {
        endpoint: LOCALHOST_FALLBACK_ENDPOINT,
        error,
      });
    }
  }

  private bootstrapConfiguredOverride(endpoint: string): void {
    const connection = connectionFromListen(endpoint);
    if (!connection) {
      return;
    }
    if (registryHasConnection(this.hosts, connection)) {
      return;
    }
    if (this.configuredOverrideBootstrapInFlight) {
      return;
    }

    const bootstrap = this.runConfiguredOverrideBootstrap(endpoint, connection).finally(() => {
      if (this.configuredOverrideBootstrapInFlight === bootstrap) {
        this.configuredOverrideBootstrapInFlight = null;
      }
    });
    this.configuredOverrideBootstrapInFlight = bootstrap;
  }

  private async runConfiguredOverrideBootstrap(
    endpoint: string,
    connection: HostConnection,
  ): Promise<void> {
    let attempt = 0;
    while (!registryHasConnection(this.hosts, connection)) {
      attempt += 1;
      try {
        await this.probeAndUpsertConnection({
          connection,
          timeoutMs: isPreviewTestEndpoint(endpoint)
            ? 15000
            : DEFAULT_LOCALHOST_BOOTSTRAP_TIMEOUT_MS,
        });
        return;
      } catch (error) {
        if (attempt === 1 || attempt % 10 === 0) {
          console.warn("[HostRuntime] configured bootstrap probe failed", {
            endpoint,
            attempt,
            error,
          });
        }
        // Missing owner credentials require explicit pairing; retrying the same
        // unpaired connection cannot repair it. Enrollment registers its own host.
        if (error instanceof Error && error.message === "OWNER_REPAIR_REQUIRED") return;
        await delay(CONFIGURED_OVERRIDE_BOOTSTRAP_RETRY_MS);
      }
    }
  }

  private async bootstrapInitialConnectionHint(
    hint: InitialDaemonConnectionHint,
  ): Promise<boolean> {
    const connection = connectionFromListen(hint.listen);
    if (!connection) {
      return false;
    }
    const connectionWithHint: HostConnection =
      connection.type === "directTcp"
        ? { ...connection, useTls: hint.useTls ?? connection.useTls ?? false }
        : connection;
    if (registryHasConnection(this.hosts, connectionWithHint)) {
      return true;
    }

    try {
      await this.probeAndUpsertConnection({
        connection: connectionWithHint,
        timeoutMs: DEFAULT_LOCALHOST_BOOTSTRAP_TIMEOUT_MS,
      });
      return true;
    } catch (error) {
      console.warn("[HostRuntime] initial connection hint probe failed", {
        listen: hint.listen,
        useTls: hint.useTls,
        error,
      });
      return false;
    }
  }

  /**
   * Creates the host's directory and timeline replicas and restores its cached directory, so a
   * route waiting on the cache always gets an answer.
   */
  private startDirectory(serverId: string, controller: HostRuntimeController): DirectorySync {
    const directory = new DirectorySync(
      serverId,
      {
        onAgentStoppedRunning: (agentId) => void this.heldMessages.flush({ serverId, agentId }),
        onAgentDirectorySynced: () => this.heldMessages.flushHost(serverId),
        markAgentLoading: () => controller.markAgentDirectorySyncLoading(),
        markAgentReady: () => controller.markAgentDirectorySyncReady(),
        markAgentError: (error) => controller.markAgentDirectorySyncError(error),
      },
      this.replicaCache,
      (agentIds) => this.agentArchiveReconciler.onObservedAgentsChanged(serverId, agentIds),
    );
    this.directorySyncByServer.set(serverId, directory);
    this.timelineReplicaByServer.set(
      serverId,
      createTimelineReplica({
        serverId,
        storage: this.timelineStorage(serverId, directory),
        prepareAgent: (agentId) => directory.prepareAgentRoute(agentId),
      }),
    );
    void directory.restoreCachedDirectory().catch(() => undefined);
    return directory;
  }

  reconcileServerId(oldServerId: string, newServerId: string): void {
    if (oldServerId === newServerId) {
      return;
    }
    const controller = this.controllers.get(oldServerId);
    if (!controller) {
      return;
    }
    if (this.controllers.has(newServerId)) {
      return;
    }

    rekeyMap(this.controllers, oldServerId, newServerId);
    rekeyMap(this.lastConnectionStatusByServer, oldServerId, newServerId);
    rekeyMap(this.lastOnlineEpochByServer, oldServerId, newServerId);
    rekeyMap(this.connectionStatusStartedAtByServer, oldServerId, newServerId);
    this.replicaCache.reconcileServerId(oldServerId, newServerId);
    projectIconCache.reconcileServerId(oldServerId, newServerId);
    this.directorySyncByServer.get(oldServerId)?.dispose();
    this.directorySyncByServer.delete(oldServerId);
    this.timelineReplicaByServer.delete(oldServerId);
    this.agentArchiveReconciler.clearForServer(oldServerId);
    const directory = this.startDirectory(newServerId, controller);
    controller.adoptReconciledServerId(newServerId);
    const snapshot = controller.getSnapshot();
    this.clearHostReplica(oldServerId);
    this.syncSessionReplica(newServerId, snapshot);
    directory.connectionChanged({
      client: snapshot.client,
      status: snapshot.connectionStatus === "online" ? "online" : "offline",
      source: {
        clientGeneration: snapshot.clientGeneration,
        connectionEpoch: snapshot.connectionEpoch,
      },
    });

    const listeners = this.serverListeners.get(oldServerId);
    if (listeners) {
      this.serverListeners.delete(oldServerId);
      const merged = this.serverListeners.get(newServerId) ?? new Set<() => void>();
      for (const listener of listeners) {
        merged.add(listener);
      }
      this.serverListeners.set(newServerId, merged);
    }

    this.hosts = this.hosts.map((host) =>
      host.serverId === oldServerId
        ? { ...host, serverId: newServerId, updatedAt: new Date().toISOString() }
        : host,
    );
    this.emitHostList();
    this.emit(newServerId);
    void this.persistHosts().catch((error) =>
      console.error("[HostRuntime] Failed to persist host registry", error),
    );
  }

  async upsertDirectConnection(input: {
    serverId: string;
    endpoint: string;
    useTls?: boolean;
    password?: string;
    label?: string;
    existingClient?: DaemonClient;
  }): Promise<HostProfile> {
    const endpoint = normalizeHostPort(input.endpoint);
    const password = input.password?.trim();
    return this.upsertHostConnection({
      serverId: input.serverId,
      label: input.label,
      password,
      connection: {
        id: `direct:${endpoint}`,
        type: "directTcp",
        endpoint,
        useTls: input.useTls ?? false,
      },
      existingClient: input.existingClient,
    });
  }

  async probeAndUpsertConnection(input: {
    connection: HostConnection;
    password?: string;
    label?: string;
    timeoutMs?: number;
  }): Promise<{
    profile: HostProfile;
    serverId: string;
    hostname: string | null;
    platform: HostPlatform | null;
  }> {
    if (input.connection.type === "relay") {
      throw new Error("Cannot probe a relay connection without a server id.");
    }
    const probeHost: HostProfile = {
      serverId: "",
      ...(input.password ? { password: input.password } : {}),
      label: input.label ?? input.connection.id,
      appearance: defaultHostAppearance(),
      lifecycle: {},
      connections: [input.connection],
      preferredConnectionId: input.connection.id,
      createdAt: new Date(0).toISOString(),
      updatedAt: new Date(0).toISOString(),
    };
    const {
      client,
      serverId,
      hostname,
      platform = null,
    } = await this.deps.connectToDaemon({
      host: probeHost,
      connection: input.connection,
      ...(input.timeoutMs !== undefined ? { timeoutMs: input.timeoutMs } : {}),
    });
    // Ownership of the connected probe transfers to the controller via
    // upsertHostConnection. Close it here on failure so a stranded probe can
    // never linger next to the authoritative session socket for this host.
    try {
      const profile = await this.upsertHostConnection({
        serverId,
        label: input.label ?? hostname ?? undefined,
        hostname,
        platform,
        password: input.password,
        connection: input.connection,
        existingClient: client,
      });
      return { profile, serverId, hostname, platform };
    } catch (error) {
      await client.close().catch(() => undefined);
      throw error;
    }
  }

  async probeAndUpsertDirectConnection(input: {
    endpoint: string;
    useTls?: boolean;
    password?: string;
    label?: string;
  }): Promise<{
    profile: HostProfile;
    serverId: string;
    hostname: string | null;
    platform: HostPlatform | null;
  }> {
    const endpoint = normalizeHostPort(input.endpoint);
    const password = input.password?.trim();
    return this.probeAndUpsertConnection({
      label: input.label,
      password,
      connection: {
        id: `direct:${endpoint}`,
        type: "directTcp",
        endpoint,
        useTls: input.useTls ?? false,
      },
    });
  }

  async probeAndUpsertRemoteSshConnection(input: {
    host: string;
    sshPort?: number;
    daemonPort?: number;
    password?: string;
    label?: string;
  }): Promise<{
    profile: HostProfile;
    serverId: string;
    hostname: string | null;
    platform: HostPlatform | null;
  }> {
    return this.probeAndUpsertConnection({
      label: input.label,
      // The daemon hashes and compares the password verbatim (`paseo daemon
      // set-password` keeps what it reads), so whitespace is significant here.
      password: input.password ? input.password : undefined,
      connection: createRemoteSshHostConnection(input),
    });
  }

  async upsertRelayConnection(input: {
    serverId: string;
    relayEndpoint: string;
    useTls?: boolean;
    daemonPublicKeyB64: string;
    label?: string;
    hostname?: string | null;
    platform?: HostPlatform | null;
    password?: string;
  }): Promise<HostProfile> {
    const relayEndpoint = normalizeHostPort(input.relayEndpoint);
    const useTls = input.useTls ?? false;
    const daemonPublicKeyB64 = input.daemonPublicKeyB64.trim();
    if (!daemonPublicKeyB64) {
      throw new Error("daemonPublicKeyB64 is required");
    }
    const explicitUseTls = input.useTls !== undefined;
    const profile = await this.upsertHostConnection({
      serverId: input.serverId,
      label: input.label,
      hostname: input.hostname,
      platform: input.platform,
      connection: {
        id: useTls ? `relay:wss:${relayEndpoint}` : `relay:${relayEndpoint}`,
        type: "relay",
        relayEndpoint,
        ...(explicitUseTls ? { useTls } : {}),
        daemonPublicKeyB64,
      },
    });
    if (input.password) {
      await this.setHostPassword(profile.serverId, input.password);
      return this.hosts.find((host) => host.serverId === profile.serverId) ?? profile;
    }
    return profile;
  }

  /**
   * Connect/join path for a relay offer. Only a code-carrying offer is trusted
   * here: a code-less offer arrives from a deep link, QR scan or pasted URL that
   * this device cannot authenticate, so presenting an account bearer to it would
   * leak the session to whoever set the relay endpoint. Account admission is
   * therefore driven only by the authenticated account directory
   * (`enrollAccountHost`), never by an untrusted offer.
   */
  async upsertConnectionFromOffer(
    offer: ConnectionOffer,
    label?: string,
    source: LinkSource = "external",
  ): Promise<HostProfile> {
    const ownerClient = getOwnerEnrollmentClient();
    if (!ownerClient) throw new Error("OWNER_CLIENT_UPDATE_REQUIRED");
    const invitation = ownerInvitationFromConnectionOffer(offer);
    await this.ensureRegistryLoaded();
    if (!(await this.hostConfirmations.confirmLink(offer, this.hosts, source))) {
      throw new Error("PAIRING_CANCELLED");
    }
    const profile = await this.enrollHost({
      invitation,
      label,
      enroll: () => ownerClient.enroll(invitation),
    }).catch(async (error: unknown) => {
      // The socket only reports that it closed; ask the relay whether the plan is the reason.
      if (await relayRequiresPaidPlan(offer)) throw new Error("RELAY_PLAN_REQUIRED");
      throw error;
    });
    // The owner offer carries no security mode, so a strict link's pin is applied here.
    if (offer.minimumSecurityMode === "protected") {
      await this.pinRelayProtectedSecurity({
        serverId: profile.serverId,
        daemonPublicKeyB64: offer.daemonPublicKeyB64.trim(),
      });
      return this.hosts.find((host) => host.serverId === profile.serverId) ?? profile;
    }
    return profile;
  }

  /** Replace local authority through the same lifecycle on desktop, native, QR and links. */
  enrollHost(input: HostEnrollmentInput): Promise<HostProfile> {
    const operation = this.accountCleanupPersistence
      ? this.enrollAfterCleanupPersistence(input)
      : this.runManualEnrollment(input);
    this.manualEnrollments.add(operation);
    const complete = () => this.manualEnrollments.delete(operation);
    void operation.then(complete, complete);
    return operation;
  }

  private async enrollAfterCleanupPersistence(input: HostEnrollmentInput): Promise<HostProfile> {
    while (this.accountCleanupPersistence) await this.accountCleanupPersistence;
    return this.runManualEnrollment(input);
  }

  private async runManualEnrollment(input: HostEnrollmentInput): Promise<HostProfile> {
    const invitation = OwnerEnrollmentInvitationSchema.parse(input.invitation);
    const serverId = invitation.offer.serverId;
    if (hasModifiedPanelsForServer(serverId)) throw new Error("OWNER_ENROLLMENT_UNSAVED_FILES");
    if (this.enrollments.has(serverId)) throw new Error("OWNER_ENROLLMENT_IN_PROGRESS");
    this.enrollments.add(serverId);
    const previous = this.hosts.find((host) => host.serverId === serverId);
    try {
      await this.retireHostAuthority(serverId);
      let enrolled: Awaited<ReturnType<HostEnrollmentInput["enroll"]>>;
      try {
        enrolled = await input.enroll();
      } catch (error) {
        // A refused or unanswered code issued nothing, so the saved credential is the one this
        // computer already worked with. Keep the computer instead of forgetting it.
        if (previous) await this.restoreRetiredHost(previous);
        throw error;
      }
      if (enrolled.serverId !== serverId || !equal(enrolled.offer, invitation.offer)) {
        throw new Error("OWNER_ENROLLMENT_HOST_MISMATCH");
      }
      return await this.adoptEnrolledOwner(serverId, previous, enrolled, input.label);
    } finally {
      this.enrollments.delete(serverId);
    }
  }

  /**
   * Account-login admission for a host owned by the signed-in account. The owner
   * client proves this device's key and presents the account's live bearer; the host
   * returns an owner principal only when that account is its bound owner, so no
   * desktop step or invitation is needed. Registration reuses the invitation
   * lifecycle so old authority is retired before the new credential commits.
   */
  async enrollAccountHost(input: {
    offer: OwnerConnectionOffer;
    accessToken: string;
    isCurrent?(): boolean;
    /** Display-only, as the account directory lists this computer. */
    hostname?: string | null;
    platform?: HostPlatform | null;
  }): Promise<HostProfile> {
    const scope = captureAccountSessionScope();
    const generation = getAccountPairingGeneration();
    const current = () =>
      scope.isCurrent() &&
      input.isCurrent?.() !== false &&
      generation === getAccountPairingGeneration();
    try {
      await waitForAccountPairingCleanup();
      if (!current()) throw new Error("ACCOUNT_AUTH_REQUIRED");
      const client = getOwnerEnrollmentClient();
      if (!client?.enrollWithAccount) throw new Error("OWNER_CLIENT_UPDATE_REQUIRED");
      const serverId = input.offer.serverId;
      if (hasModifiedPanelsForServer(serverId)) throw new Error("OWNER_ENROLLMENT_UNSAVED_FILES");
      if (this.enrollments.has(serverId)) throw new Error("OWNER_ENROLLMENT_IN_PROGRESS");
      this.enrollments.add(serverId);
      const previous = this.hosts.find((host) => host.serverId === serverId);
      let enrolled: Awaited<ReturnType<NonNullable<typeof client.enrollWithAccount>>> | undefined;
      let adopted: HostProfile | undefined;
      try {
        await this.retireHostAuthority(serverId, current);
        if (!current()) throw new Error("ACCOUNT_AUTH_REQUIRED");
        enrolled = await client.enrollWithAccount({
          offer: input.offer,
          accessToken: input.accessToken,
          isCurrent: current,
        });
        if (!current()) throw new Error("ACCOUNT_AUTH_REQUIRED");
        if (enrolled.serverId !== serverId || !equal(enrolled.offer, input.offer))
          throw new Error("OWNER_ENROLLMENT_HOST_MISMATCH");
        adopted = await this.adoptEnrolledOwner(
          serverId,
          previous,
          enrolled,
          undefined,
          true,
          current,
          input,
        );
        if (!current()) throw new Error("ACCOUNT_AUTH_REQUIRED");
        return adopted;
      } catch (error) {
        try {
          // Never remove a replacement profile or use an ID-only credential forget.
          if (adopted && this.hosts.find((host) => host.serverId === serverId) === adopted) {
            this.setHostsAndSync(this.hosts.filter((host) => host !== adopted));
            await this.persistHosts();
          }
        } finally {
          // Browser/native return an exact-issued cleanup; Electron stays Main-owned.
          await enrolled?.discard?.();
        }
        throw error;
      } finally {
        this.enrollments.delete(serverId);
      }
    } finally {
      scope.release();
    }
  }

  /**
   * Repair an account-paired host by re-admitting this device through the host.
   * The same path first pairs a saved computer this device holds no pairing for, such as one
   * reached over SSH or through another computer, without dropping those routes.
   *
   * The offer must come from the authenticated account directory and must keep
   * the server id and daemon key this device already pinned; the host still
   * verifies the live account bearer, so neither the directory nor this client
   * can turn a different account or key into access.
   *
   * Unlike a fresh enrollment, this updates the existing profile in place: the
   * host has to accept before the saved connection is replaced, so an offline or
   * refusing host keeps its current label, routes and drafts.
   */
  async repairAccountConnection(input: {
    offer: OwnerConnectionOffer;
    accessToken: string;
    isCurrent?(): boolean;
  }): Promise<HostProfile> {
    const scope = captureAccountSessionScope();
    const generation = getAccountPairingGeneration();
    const current = () =>
      scope.isCurrent() &&
      input.isCurrent?.() !== false &&
      generation === getAccountPairingGeneration();
    const serverId = input.offer.serverId;
    try {
      await waitForAccountPairingCleanup();
      if (!current()) throw new Error("ACCOUNT_AUTH_REQUIRED");
      const previous = this.hosts.find((host) => host.serverId === serverId);
      if (!previous) throw new Error("OWNER_ACCOUNT_REPAIR_UNAVAILABLE");
      await assertAccountPairable(previous, input.offer.daemonPublicKeyB64);
      if (!current()) throw new Error("ACCOUNT_AUTH_REQUIRED");
      if (hasModifiedPanelsForServer(serverId)) throw new Error("OWNER_ENROLLMENT_UNSAVED_FILES");
      if (this.enrollments.has(serverId)) throw new Error("OWNER_ENROLLMENT_IN_PROGRESS");
      const client = getOwnerEnrollmentClient();
      if (!client?.enrollWithAccount) throw new Error("OWNER_CLIENT_UPDATE_REQUIRED");
      this.enrollments.add(serverId);
      let enrolled: Awaited<ReturnType<NonNullable<typeof client.enrollWithAccount>>> | undefined;
      try {
        enrolled = await client.enrollWithAccount({
          offer: input.offer,
          accessToken: input.accessToken,
          isCurrent: current,
        });
        if (!current()) throw new Error("ACCOUNT_AUTH_REQUIRED");
        if (enrolled.serverId !== serverId || !equal(enrolled.offer, input.offer))
          throw new Error("OWNER_ENROLLMENT_HOST_MISMATCH");
        const connection = connectionFromSavedOwnerOffer(enrolled.offer);
        this.ownerAuthorityRevisions.set(
          serverId,
          (this.ownerAuthorityRevisions.get(serverId) ?? 0) + 1,
        );
        const nextHosts = this.hosts.map((host) =>
          host.serverId === serverId ? repairAccountHostProfile(host, connection) : host,
        );
        await this.persistHosts(nextHosts);
        this.setHostsAndSync(nextHosts);
        setOwnerPairedHost(serverId, true);
        const repaired = nextHosts.find((host) => host.serverId === serverId);
        if (!repaired) throw new Error("OWNER_ENROLLMENT_HOST_MISMATCH");
        // The saved route may not have changed, but the credential did: drop the
        // client created with the old credential so the next probe uses this one.
        // A first pairing replaces no credential, so the working route stays in use.
        if (previous.accountPaired)
          await this.controllers
            .get(serverId)
            ?.activateConnection({ connectionId: connection.id })
            .catch(() => undefined);
        return repaired;
      } catch (error) {
        // The host issued nothing usable, so the prior profile and credential stay.
        try {
          await enrolled?.discard?.();
        } catch {
          // Keep the original repair failure.
        }
        throw error;
      } finally {
        this.enrollments.delete(serverId);
      }
    } finally {
      scope.release();
    }
  }

  private async restoreRetiredHost(previous: HostProfile): Promise<void> {
    if (this.hosts.some((host) => host.serverId === previous.serverId)) return;
    this.setHostsAndSync([...this.hosts, previous]);
    await this.persistHosts();
  }

  /** Stop every live controller and persisted authority for one host before re-enrollment. */
  private async retireHostAuthority(
    serverId: string,
    admissionCurrent?: () => boolean,
  ): Promise<void> {
    const assertCurrent = () => {
      if (admissionCurrent && !admissionCurrent()) throw new Error("ACCOUNT_AUTH_REQUIRED");
    };
    assertCurrent();
    this.ownerAuthorityRevisions.set(
      serverId,
      (this.ownerAuthorityRevisions.get(serverId) ?? 0) + 1,
    );
    const controller = this.controllers.get(serverId);
    if (controller) {
    }
    const stopped = controller?.stop();
    // Persist the disconnected state before credentials can change. Failure never resumes
    // the previous direct/SSH/relay authority, including after restarting this app.
    if (admissionCurrent) {
      try {
        assertCurrent();
        this.setHostsAndSync(this.hosts.filter((host) => host.serverId !== serverId));
        assertCurrent();
        await this.persistHosts();
      } finally {
        // Captured controller disposal remains owned even after account retirement.
        await stopped;
      }
    } else {
      // Manual enrollment retains its existing retirement and error ordering.
      this.setHostsAndSync(this.hosts.filter((host) => host.serverId !== serverId));
      await this.persistHosts();
      await stopped;
    }
    assertCurrent();
    await this.replicaCache.flush();
    assertCurrent();
    await closeRemotePreviewsForHost(serverId);
    assertCurrent();
    await this.clearEnrollmentObservations(serverId, admissionCurrent);
  }

  private async adoptEnrolledOwner(
    serverId: string,
    previous: HostProfile | undefined,
    enrolled: { serverId: string; label: string; offer: OwnerConnectionOffer },
    label?: string,
    accountPaired = false,
    admissionCurrent?: () => boolean,
    computer?: ListedComputer,
  ): Promise<HostProfile> {
    if (admissionCurrent && !admissionCurrent()) throw new Error("ACCOUNT_AUTH_REQUIRED");
    this.ownerAuthorityRevisions.set(
      serverId,
      (this.ownerAuthorityRevisions.get(serverId) ?? 0) + 1,
    );
    const connection = connectionFromSavedOwnerOffer(enrolled.offer);
    const now = new Date().toISOString();
    const profile: HostProfile = {
      accountPaired,
      serverId,
      // A user-set host name survives re-pairing; enrollment labels only apply when
      // the host is new. Enrollment labels identify the client principal, not the computer.
      label: previous?.label ?? label ?? serverId,
      ...admittedDisplayMetadata(computer, previous),
      appearance: previous?.appearance ?? defaultHostAppearance(),
      lifecycle: previous?.lifecycle ?? {},
      createdAt: previous?.createdAt ?? now,
      updatedAt: now,
      connections: [connection],
      preferredConnectionId: connection.id,
    };
    const { profiles: nextHosts, profile: saved } = addPairedProfile(this.hosts, profile);
    try {
      await this.persistHosts(nextHosts);
    } catch (error) {
      // Storage can report failure after writing bytes. An account candidate
      // must not survive that failure as a saved profile.
      if (admissionCurrent) await this.persistHosts();
      throw error;
    }
    if (admissionCurrent && !admissionCurrent()) {
      // The candidate has never reached controllers. Restore only the current
      // registry, including any newer changes, before reporting a retired write.
      await this.persistHosts();
      throw new Error("ACCOUNT_AUTH_REQUIRED");
    }
    // Re-pairing replaces the profile outright, so trust granted to the previous daemon
    // key is dropped here. Without a saved profile there is no key to match it against.
    const key = enrolled.offer.daemonPublicKeyB64;
    if (!previous || findReplacedRelayKey(previous.connections, key) !== null) {
      this.onHostTrustReset(serverId);
    }
    this.setHostsAndSync(nextHosts);
    setOwnerPairedHost(serverId, true);
    return saved;
  }

  private async clearEnrollmentObservations(
    serverId: string,
    admissionCurrent?: () => boolean,
  ): Promise<void> {
    const assertCurrent = () => {
      if (admissionCurrent && !admissionCurrent()) throw new Error("ACCOUNT_AUTH_REQUIRED");
    };
    assertCurrent();
    await queryClient.cancelQueries({ predicate: (query) => query.queryKey[1] === serverId });
    assertCurrent();
    queryClient.removeQueries({ predicate: (query) => query.queryKey[1] === serverId });
    // The provider snapshot cache is a regenerable optimization. A slow or failed cache
    // scan (LYRE_PROVIDER_CACHE_TIMEOUT on a constrained device) must not abort pairing;
    // stale entries are replaced by the next snapshot from the enrolled host.
    await providerSnapshotCache.clearHost?.(serverId).catch(() => undefined);
    assertCurrent();
    const layouts = useWorkspaceLayoutStore.getState();
    for (const key of Object.keys(layouts.layoutByWorkspace)) {
      if (!key.startsWith(`${serverId}:`)) continue;
      for (const tab of layouts.getWorkspaceTabs(key)) {
        assertCurrent();
        if (tab.target.kind === "draft") continue;
        if (tab.target.kind === "browser")
          useBrowserStore.getState().removeBrowser(tab.target.browserId);
        assertCurrent();
        layouts.closeTab(key, tab.tabId);
      }
    }
  }

  async upsertConnectionFromOfferUrl(
    offerUrlOrFragment: string,
    label?: string,
    _password?: string,
    source: LinkSource = "external",
  ): Promise<HostProfile> {
    if (isLocalPairingLink(offerUrlOrFragment))
      return this.enrollFromLocalLink(offerUrlOrFragment, label);
    const parsed = parseOfferConnectionUrl(offerUrlOrFragment);
    return this.upsertConnectionFromOffer(parsed.offer, label, source);
  }

  /** The local QR, from a scanner, the phone camera or a pasted link. */
  private async enrollFromLocalLink(link: string, label?: string): Promise<HostProfile> {
    const client = getOwnerEnrollmentClient();
    if (!client) throw new Error("OWNER_NATIVE_CLIENT_REQUIRED");
    const invitation = parseOwnerLanInvitationLink(link.trim());
    const { serverId, daemonPublicKeyB64, endpoint } = invitation.offer;
    await this.ensureRegistryLoaded();
    const address = `${endpoint.address}:${endpoint.port}`;
    const approved = await this.hostConfirmations.confirmLocalLink(
      { serverId, daemonPublicKeyB64, address },
      this.hosts,
    );
    if (!approved) throw new Error("PAIRING_CANCELLED");
    return this.enrollHost({ invitation, label, enroll: () => client.enroll(invitation) });
  }

  getPendingHostConfirmation(): HostConfirmationRequest | null {
    return this.hostConfirmations.getPending();
  }

  subscribeHostConfirmation(listener: () => void): () => void {
    return this.hostConfirmations.subscribe(listener);
  }

  answerHostConfirmation(requestId: number, approved: boolean): void {
    this.hostConfirmations.answer(requestId, approved);
  }

  async probeAndUpsertConnectionFromOfferUrl(
    offerUrlOrFragment: string,
    _password?: string,
    source: LinkSource = "external",
  ): Promise<{ profile: HostProfile; serverId: string; hostname: string | null }> {
    // Link admission remains owned by Amble enrollment. A raw upstream password
    // probe must not contact an untrusted relay or bypass device-bound authority.
    const profile = await this.upsertConnectionFromOfferUrl(
      offerUrlOrFragment,
      undefined,
      undefined,
      source,
    );
    return { profile, serverId: profile.serverId, hostname: profile.hostname ?? null };
  }

  /** Pairing flow for a modal: each submit shows the host confirmation, then enrolls. */
  beginLinkPairing(source: LinkSource = "typed"): LinkPairing {
    return {
      submit: async (link) => {
        try {
          const result = await this.probeAndUpsertConnectionFromOfferUrl(link, undefined, source);
          return { status: "connected", ...result };
        } catch (error) {
          if (isHostLinkCancelled(error)) return { status: "cancelled" };
          throw error;
        }
      },
    };
  }

  async importConnectionLink(
    url: string,
    target: PairingNavigationTarget,
  ): Promise<ConnectionLinkImport> {
    if (target === "openProject") {
      const profile = await this.upsertConnectionFromOfferUrl(url);
      return { status: "connected", serverId: profile.serverId };
    }
    const pairing = this.beginLinkPairing("external");
    try {
      const result = await pairing.submit(url);
      if (result.status === "cancelled") return result;
      return { status: "connected", serverId: result.serverId };
    } catch (error) {
      const rejection = getConnectionHelloRejection(error);
      if (!rejection || !isPasswordRefusal(rejection)) throw error;
      return { status: "password_required", link: url, pairing };
    }
  }

  async upsertConnectionFromListen(input: {
    listenAddress: string;
    serverId: string;
    hostname: string | null;
    platform?: HostPlatform | null;
    prefer?: boolean;
  }): Promise<HostProfile> {
    const normalizedListenAddress = input.listenAddress.trim();
    const serverId = input.serverId.trim();
    const connection = connectionFromListen(normalizedListenAddress);
    if (!connection) {
      throw new Error(`Unsupported listen address: ${input.listenAddress}`);
    }
    if (!serverId) {
      throw new Error("Desktop daemon did not return a server id.");
    }
    return this.upsertHostConnection({
      serverId,
      label: input.hostname ?? undefined,
      hostname: input.hostname,
      platform: input.platform,
      connection,
      preferConnection: input.prefer,
    });
  }

  private async pinRelayProtectedSecurity(input: RelaySecurityPin): Promise<void> {
    const next = pinRelayProtectedSecurityInProfiles({ profiles: this.hosts, ...input });
    if (next === this.hosts) return;
    this.setHostsAndSync(next);
    await this.persistHosts();
  }

  private async updateHost(
    serverId: string,
    apply: (host: HostProfile) => HostProfile,
  ): Promise<void> {
    const updatedAt = new Date().toISOString();
    const next = this.hosts.map((host) =>
      host.serverId === serverId ? { ...apply(host), updatedAt } : host,
    );
    this.setHostsAndSync(next);
    await this.persistHosts();
  }

  async renameHost(serverId: string, label: string): Promise<void> {
    await this.updateHost(serverId, (host) => ({ ...host, label }));
  }

  async setHostPassword(serverId: string, password: string): Promise<void> {
    await this.updateHost(serverId, (host) => {
      const { password: _previous, ...rest } = host;
      return password ? { ...rest, password } : rest;
    });
  }

  async submitHostPassword(
    serverId: string,
    password: string,
    options?: { timeoutMs?: number },
  ): Promise<HostPasswordSubmissionResult> {
    const existingHost = this.hosts.find((host) => host.serverId === serverId);
    if (!existingHost) {
      return { status: "failed", message: "Host not found" };
    }
    const previousPassword = existingHost.password ?? "";
    await this.setHostPassword(serverId, password);
    const controller = this.controllers.get(serverId);
    if (!controller) {
      return { status: "failed", message: "Host not found" };
    }
    const timeoutMs = options?.timeoutMs ?? DEFAULT_PASSWORD_SUBMIT_TIMEOUT_MS;
    const attempt =
      previousPassword === password
        ? controller.runProbeCycleNow({ clearRefusals: true })
        : controller.waitForHostUpdate();
    await waitWithTimeout(attempt, timeoutMs);
    const snapshot = controller.getSnapshot();
    if (snapshot.connectionStatus === "online") {
      return { status: "online" };
    }
    if (snapshot.helloRejection) {
      return { status: "rejected", rejection: snapshot.helloRejection };
    }
    return { status: "failed", message: snapshot.lastError ?? "" };
  }

  async setHostColor(serverId: string, color: HostColor): Promise<void> {
    await this.updateHostAppearance(serverId, (host) => ({
      ...host,
      appearance: { ...host.appearance, color },
    }));
  }

  async setHostIcon(serverId: string, icon: HostIcon | null): Promise<void> {
    await this.updateHostAppearance(serverId, (host) => {
      const { icon: _previousIcon, ...rest } = host.appearance;
      return {
        ...host,
        appearance: icon ? { ...rest, icon } : rest,
      };
    });
  }

  async setHostBadgeDisplay(serverId: string, badgeDisplay: HostBadgeDisplay): Promise<void> {
    await this.updateHostAppearance(serverId, (host) => ({
      ...host,
      appearance: { ...host.appearance, badgeDisplay },
    }));
  }

  refreshActiveLatencies(serverIds?: readonly string[]): void {
    const targets = serverIds ?? this.hosts.map((host) => host.serverId);
    for (const serverId of targets) {
      const controller = this.controllers.get(serverId);
      if (controller) {
        void controller.refreshActiveLatency();
      }
    }
  }

  private updateHostAppearance(
    serverId: string,
    apply: (host: HostProfile) => HostProfile,
  ): Promise<void> {
    const update = this.hostAppearanceMutationTail.then(() =>
      this.applyHostAppearance(serverId, apply),
    );
    this.hostAppearanceMutationTail = update.catch(() => undefined);
    return update;
  }

  private async applyHostAppearance(
    serverId: string,
    apply: (host: HostProfile) => HostProfile,
  ): Promise<void> {
    const updatedAt = new Date().toISOString();
    const next = this.hosts.map((host) =>
      host.serverId === serverId ? { ...apply(host), updatedAt } : host,
    );
    await this.persistHosts(next);
    this.setHostsAndSync(next);
  }

  async removeHost(serverId: string): Promise<void> {
    forgetHostWake(serverId);
    await forgetNativeOwnerHost(serverId);
    setOwnerPairedHost(serverId, false);
    await this.revokePushNotifications({ client: this.getClient(serverId), serverId });
    this.onHostTrustReset(serverId);
    const remaining = this.hosts.filter((daemon) => daemon.serverId !== serverId);
    this.unreadableHosts = forgetUnreadableHost(this.unreadableHosts, serverId);
    this.setHostsAndSync(remaining);
    await this.persistHosts();
  }

  /** Stop account connections before waiting for offline host revocation. */
  async removeAccountHosts(accessToken?: string, afterSignOut?: Promise<void>): Promise<void> {
    const revisions = new Map(this.ownerAuthorityRevisions);
    const localAccountHosts = this.hosts
      .filter((host) => host.accountPaired)
      .map((host) => host.serverId);
    this.setHostsAndSync(this.hosts.filter((host) => !host.accountPaired));
    let saved: Awaited<ReturnType<typeof listSavedOwnerConnections>> = [];
    let readFailed = false;
    try {
      saved = await listSavedOwnerConnections();
    } catch {
      readFailed = true;
    }
    // Older clients did not save provenance. Only the authenticated host's
    // facts about this credential can identify those pairings; selections are
    // preferences and must never be used to classify a manual pairing.
    const legacyAccountHosts: string[] = [];
    const desktop = getDesktopHost()?.remoteOwner;
    await Promise.all(
      saved
        .filter((entry) => entry.accountPaired === undefined && !afterSignOut)
        .map(async (entry) => {
          try {
            const input = {
              serverId: entry.serverId,
              action: "list" as const,
              includePairingFacts: true as const,
            };
            let facts: Awaited<ReturnType<typeof manageOwnerHost>> | null = null;
            if (desktop?.manageHost) facts = await desktop.manageHost(input);
            else if (accessToken)
              facts = await manageOwnerHost(input, async () => ({
                accessToken,
                current: () => true,
              }));
            if (
              facts?.action === "list" &&
              facts.principals.some(
                (principal) => principal.self && principal.pairedBy === "Owner account",
              )
            )
              legacyAccountHosts.push(entry.serverId);
          } catch {
            /* Unknown or offline legacy pairings retain their existing authority. */
          }
        }),
    );
    if (afterSignOut) {
      await afterSignOut;
      try {
        const remaining = new Set(
          (await listSavedOwnerConnections()).map((entry) => entry.serverId),
        );
        legacyAccountHosts.push(
          ...saved.filter((entry) => !remaining.has(entry.serverId)).map((entry) => entry.serverId),
        );
      } catch {
        readFailed = true;
      }
    }
    // A manual replacement may already be saving its profile. Let that owner
    // finish before persisting cleanup, then compare its authority revision.
    while (this.manualEnrollments.size) await Promise.allSettled(this.manualEnrollments);
    const serverIds = [
      ...new Set([
        ...saved.filter((entry) => entry.accountPaired).map((entry) => entry.serverId),
        ...localAccountHosts,
        ...legacyAccountHosts,
      ]),
    ].filter(
      (serverId) =>
        (this.ownerAuthorityRevisions.get(serverId) ?? 0) === (revisions.get(serverId) ?? 0),
    );
    this.setHostsAndSync(this.hosts.filter((host) => !serverIds.includes(host.serverId)));
    const results = await Promise.allSettled([
      this.persistAccountCleanup(),
      ...serverIds.map(async (serverId) => {
        forgetHostWake(serverId);
        setOwnerPairedHost(serverId, false);
        if (afterSignOut) return; // Main already removes only its captured credential.
        const expected = saved.find((entry) => entry.serverId === serverId);
        if (!expected?.principalId) return;
        await forgetNativeOwnerHost(serverId, {
          principalId: expected.principalId,
          offer: expected.offer,
          accountPaired: expected.accountPaired,
        });
      }),
    ]);
    if (readFailed || results.some((result) => result.status === "rejected"))
      throw new Error("ACCOUNT_STORAGE_UNAVAILABLE");
  }

  private persistAccountCleanup(): Promise<void> {
    const operation = this.persistHosts();
    this.accountCleanupPersistence = operation;
    const clear = () => {
      if (this.accountCleanupPersistence === operation) this.accountCleanupPersistence = null;
    };
    void operation.then(clear, clear);
    return operation;
  }

  async removeConnection(serverId: string, connectionId: string): Promise<void> {
    const host = this.hosts.find((candidate) => candidate.serverId === serverId);
    if (host?.connections.length === 1 && host.connections[0]?.id === connectionId) {
      await this.removeHost(serverId);
      return;
    }
    if (host?.connections.find((connection) => connection.id === connectionId)?.type === "relay")
      await forgetNativeOwnerHost(serverId);
    const now = new Date().toISOString();
    const next = this.hosts
      .map((daemon) => {
        if (daemon.serverId !== serverId) return daemon;
        const remaining = daemon.connections.filter((conn) => conn.id !== connectionId);
        if (remaining.length === 0) {
          return null;
        }
        const preferred =
          daemon.preferredConnectionId === connectionId
            ? (remaining[0]?.id ?? null)
            : daemon.preferredConnectionId;
        return {
          ...daemon,
          connections: remaining,
          preferredConnectionId: preferred,
          updatedAt: now,
        } satisfies HostProfile;
      })
      .filter((entry): entry is HostProfile => entry !== null);
    this.setHostsAndSync(next);
    await this.persistHosts();
  }

  private async upsertHostConnection(input: {
    serverId: string;
    label?: string;
    hostname?: string | null;
    platform?: HostPlatform | null;
    password?: string;
    connection: HostConnection;
    preferConnection?: boolean;
    existingClient?: DaemonClient;
  }): Promise<HostProfile> {
    const now = new Date().toISOString();
    const { profiles: next, identityReplaced } = upsertHostConnectionInProfiles({
      profiles: this.hosts,
      serverId: input.serverId,
      label: input.label,
      hostname: input.hostname,
      platform: input.platform,
      connection: input.connection,
      preferConnection: input.preferConnection,
      password: input.password,
      now,
    });
    await this.persistHosts(next);
    if (identityReplaced) {
      this.onHostTrustReset(input.serverId);
    }
    this.setHostsAndSync(next, {
      initialConnectionByServerId: input.existingClient
        ? new Map([
            [
              input.serverId,
              {
                connectionId: input.connection.id,
                existingClient: input.existingClient,
              },
            ],
          ])
        : undefined,
    });
    const profile = next.find((daemon) => daemon.serverId === input.serverId);
    if (!profile) {
      throw new Error(`Host ${input.serverId} was not inserted`);
    }
    return profile;
  }

  private setHostsAndSync(
    hosts: HostProfile[],
    options?: {
      initialConnectionByServerId?: Map<
        string,
        { connectionId: string; existingClient: DaemonClient }
      >;
    },
  ): void {
    this.hosts = oneProfilePerComputer(hosts);
    this.syncHosts(this.hosts, options);
    this.emitHostList();
  }

  private async persistHosts(hosts = this.hosts): Promise<void> {
    if (this.hostRegistryStorageUnreadable) throw new Error("HOST_REGISTRY_UNREADABLE");
    await this.storage.setItem(
      REGISTRY_STORAGE_KEY,
      JSON.stringify(writeHostRegistry(oneProfilePerComputer(hosts), this.unreadableHosts)),
    );
  }

  /**
   * Parses the stored registry without removing it. A value that isn't a JSON array is copied to
   * `<key>:unreadable` first; persisting stays blocked while the registry is unreadable.
   */
  private async parseStoredRegistry(raw: string): Promise<unknown[] | null> {
    try {
      const value: unknown = JSON.parse(raw);
      if (Array.isArray(value)) return value;
    } catch {
      // Not JSON: copied aside below.
    }
    await this.storage.setItem(`${REGISTRY_STORAGE_KEY}:unreadable`, raw);
    return null;
  }

  private emitHostList(): void {
    this.hostListVersion += 1;
    for (const listener of this.hostListListeners) {
      listener();
    }
  }

  syncHosts(
    hosts: HostProfile[],
    options?: {
      initialConnectionByServerId?: Map<
        string,
        { connectionId: string; existingClient: DaemonClient }
      >;
    },
  ): void {
    this.replicaCache.setHosts(hosts.map((host) => host.serverId));
    projectIconCache.setHosts(hosts.map((host) => host.serverId));
    const nextIds = new Set(hosts.map((host) => host.serverId));
    for (const [serverId, controller] of this.controllers) {
      if (nextIds.has(serverId)) {
        continue;
      }
      this.hostObservations.get(serverId)?.unsubscribe();
      void this.hostObservations.get(serverId)?.observation.release();
      this.hostObservations.delete(serverId);
      this.fleetDirectoryDemand.get(serverId)?.();
      this.fleetDirectoryDemand.delete(serverId);
      this.controllers.delete(serverId);
      this.lastConnectionStatusByServer.delete(serverId);
      this.lastOnlineEpochByServer.delete(serverId);
      this.connectionStatusStartedAtByServer.delete(serverId);
      this.directorySyncByServer.get(serverId)?.dispose();
      this.directorySyncByServer.delete(serverId);
      this.timelineReplicaByServer.delete(serverId);
      this.agentArchiveReconciler.clearForServer(serverId);
      this.clearHostReplica(serverId);
      void controller.stop();
      this.emit(serverId);
    }

    for (const host of hosts) {
      const initialConnection = options?.initialConnectionByServerId?.get(host.serverId);
      const existing = this.controllers.get(host.serverId);
      if (existing) {
        void existing.updateHost(host);
        if (initialConnection) {
          void existing.activateConnection(initialConnection).catch(() => {
            void initialConnection.existingClient.close().catch(() => undefined);
          });
        }
        continue;
      }
      const controller = new HostRuntimeController({
        host,
        deps: this.deps,
        onReconcileServerId: (oldId, newId) => this.reconcileServerId(oldId, newId),
        onRelayProtectedSecurityNegotiated: (pin) => void this.pinRelayProtectedSecurity(pin),
      });
      this.controllers.set(host.serverId, controller);
      useSessionStore.getState().initializeSession(host.serverId, null);
      this.startDirectory(host.serverId, controller);
      const initialSnapshot = controller.getSnapshot();
      this.lastConnectionStatusByServer.set(host.serverId, initialSnapshot.connectionStatus);
      if (initialSnapshot.connectionStatus === "online") {
        this.lastOnlineEpochByServer.set(host.serverId, initialSnapshot.connectionEpoch);
      }
      this.connectionStatusStartedAtByServer.set(host.serverId, Date.now());
      controller.subscribe(() => {
        const snapshot = controller.getSnapshot();
        if (this.controllers.get(snapshot.serverId) !== controller) return;
        this.syncSessionReplica(snapshot.serverId, snapshot);
        this.syncDirectoryConnection(snapshot.serverId);
        this.syncHostDiscovery(snapshot.serverId);
        this.emit(snapshot.serverId);
      });
      void controller
        .start(
          initialConnection
            ? {
                initialConnection,
              }
            : {},
        )
        .catch((error) => {
          const message = error instanceof Error ? error.message : String(error);
          controller.markStartupError(message);
        });
      this.emit(host.serverId);
    }
  }

  private syncHostDiscovery(serverId: string): void {
    const client = this.getClient(serverId);
    const previous = this.hostObservations.get(serverId);
    if (previous?.client === client) return;
    previous?.unsubscribe();
    void previous?.observation.release();
    this.hostObservations.delete(serverId);
    // A host reached through another daemon must not discover hosts of its own, or routes would
    // chain and loop. A host reached directly may, even when it also has a saved Via connection.
    const reachedThroughAnotherHost =
      this.controllers.get(serverId)?.getSnapshot().activeConnection?.type === "routed";
    if (
      !client?.isConnected ||
      !client.getLastServerInfoMessage()?.features?.connectedHosts ||
      reachedThroughAnotherHost
    )
      return;
    const observation = client.observeHosts();
    const apply = (directory: HostDirectory) => {
      if (this.hostObservations.get(serverId)?.client !== client) return;
      // Another computer's list is never a way to reach anything: it adds no computer and no
      // route. It only wakes the directory of computers this device has paired itself.
      for (const target of directory.hosts) {
        if (!target.serverId || target.serverId === serverId) continue;
        if (!this.directorySyncByServer.has(target.serverId)) continue;
        if (!this.fleetDirectoryDemand.has(target.serverId))
          this.fleetDirectoryDemand.set(
            target.serverId,
            this.acquireDirectoryDemand(target.serverId),
          );
      }
    };
    const unsubscribe = observation.subscribe({
      snapshot: apply,
      update: (message) => {
        if (message.type === "hosts.changed") apply(message.payload.directory);
      },
    });
    this.hostObservations.set(serverId, { client, observation, unsubscribe });
    void observation.ready.then(apply).catch(() => undefined);
  }

  private syncSessionReplica(serverId: string, snapshot: HostRuntimeSnapshot): void {
    if (!snapshot.client) {
      return;
    }
    const sessionStore = useSessionStore.getState();
    sessionStore.initializeSession(serverId, snapshot.client, snapshot.clientGeneration);
    sessionStore.updateSessionClient(serverId, snapshot.client, snapshot.clientGeneration);
    // A reconnect keeps the same client, so the daemon's handshake (a restart or upgrade can
    // change its version and features) only reaches the store here. The client clears it while
    // disconnected; keep the last known value until the next handshake.
    const serverInfo = snapshot.client.getLastServerInfoMessage();
    if (serverInfo) {
      sessionStore.updateSessionServerInfo(serverId, toDaemonServerInfo(serverInfo));
    }
  }

  private clearHostReplica(serverId: string): void {
    this.heldMessages.clearHost(serverId);
    forgetHostPermissions(serverId);
    useSessionStore.getState().clearSession(serverId);
    useWorkspaceSetupStore.getState().clearServer(serverId);
  }

  private syncConnectedHostMetadata(serverId: string, client: DaemonClient | null): void {
    const host = this.hosts.find((entry) => entry.serverId === serverId);
    const info = client?.getLastServerInfoMessage();
    if (!host || info?.serverId !== serverId) return;
    const hostname = info?.hostname?.trim();
    const platform = info.platform ?? null;
    const needsName = host.label === serverId && Boolean(hostname);
    if (!needsName && (!platform || platform === host.platform)) return;
    // Cache the reported OS even for a named connection, so Automatic also works
    // offline. Older peers without platform metadata retain the last known OS.
    // Keep the existing metadata/name update timing and preserve the saved alias.
    void this.updateHost(serverId, (entry) => ({
      ...entry,
      ...(entry.label === serverId && hostname ? { label: hostname, hostname } : {}),
      ...(platform ? { platform } : {}),
    })).catch(() => {
      console.warn("[HostRuntime] Could not persist the connected host metadata.");
    });
  }

  private syncDirectoryConnection(serverId: string): void {
    const controller = this.controllers.get(serverId);
    if (!controller) {
      this.lastConnectionStatusByServer.delete(serverId);
      this.lastOnlineEpochByServer.delete(serverId);
      this.connectionStatusStartedAtByServer.delete(serverId);
      return;
    }
    const snapshot = controller.getSnapshot();
    const directory = this.directorySyncByServer.get(serverId);
    directory?.connectionChanged({
      client: snapshot.client,
      status: snapshot.connectionStatus === "online" ? "online" : "offline",
      source: {
        clientGeneration: snapshot.clientGeneration,
        connectionEpoch: snapshot.connectionEpoch,
      },
    });
    const previousStatus = this.lastConnectionStatusByServer.get(serverId);
    const previousOnlineEpoch = this.lastOnlineEpochByServer.get(serverId);
    const statusChanged = previousStatus !== snapshot.connectionStatus;
    const isUnavailable =
      snapshot.connectionStatus !== "online" && snapshot.connectionStatus !== "idle";
    const wasUnavailable =
      previousStatus !== undefined && previousStatus !== "online" && previousStatus !== "idle";
    if (statusChanged && (!wasUnavailable || !isUnavailable)) {
      this.connectionStatusStartedAtByServer.set(serverId, Date.now());
    }
    this.lastConnectionStatusByServer.set(serverId, snapshot.connectionStatus);
    const didTransitionOnline =
      snapshot.connectionStatus === "online" &&
      (previousStatus !== "online" || previousOnlineEpoch !== snapshot.connectionEpoch);
    if (snapshot.connectionStatus === "online") {
      this.lastOnlineEpochByServer.set(serverId, snapshot.connectionEpoch);
    }
    if (previousStatus === "online" && snapshot.connectionStatus !== "online") {
      this.agentArchiveReconciler.flushForServer(serverId);
    }
    if (didTransitionOnline) {
      this.heldMessages.reconnected(serverId);
      this.syncConnectedHostMetadata(serverId, snapshot.client);
      useSessionStore.getState().bumpHistorySyncGeneration(serverId);
      // Checkout git data is push-driven; pushes emitted while disconnected are gone for
      // good (the daemon dedupes by snapshot fingerprint). Mark the caches stale so active
      // queries refetch now and evicted ones on their next mount.
      void invalidateCheckoutGitQueriesForServer(queryClient, serverId);
      invalidateServerDataQueriesAfterReconnect({ queryClient, serverId });
      void queryClient.invalidateQueries({ queryKey: schedulesQueryBaseKey });
      if (this.agentArchiveReconciler.hasPendingForServer(serverId)) {
        void this.reconcilePendingArchivesAfterReconnect(serverId);
      }
    }
  }

  /** Retries or discards the startup settings that failed to apply after a provider switch. */
  async recoverFailedStartupSettings(
    serverId: string,
    agentId: string,
    action: "retry" | "discard",
  ): Promise<boolean> {
    if (action === "discard") {
      discardFailedStartupSettings(serverId, agentId);
      void this.heldMessages.flush({ serverId, agentId });
      return true;
    }
    const client = useSessionStore.getState().sessions[serverId]?.client;
    if (!client) {
      return false;
    }
    const result = await applyFailedStartupSettings({ serverId, agentId, client });
    if (result.applied) void this.heldMessages.flush({ serverId, agentId });
    return result.applied;
  }

  /** Messages this device is keeping until the host can take them. */
  get held(): HeldDelivery {
    return this.heldMessages;
  }

  applyAgentTurnLiveness(
    serverId: string,
    agentId: string,
    transition: TurnLivenessTransition | readonly TurnLivenessTransition[],
  ): void {
    this.directorySyncByServer.get(serverId)?.applyAgentTurnLiveness(agentId, transition);
  }

  beginAgentCancellation(serverId: string, agentId: string): number {
    const requestId = ++this.nextCancellationRequestId;
    this.applyAgentTurnLiveness(serverId, agentId, { type: "cancellation_started", requestId });
    return requestId;
  }

  settleAgentCancellation(serverId: string, agentId: string, requestId: number): void {
    this.applyAgentTurnLiveness(serverId, agentId, { type: "cancellation_settled", requestId });
  }

  acceptAgentSnapshot(serverId: string, agent: Agent): Agent {
    return this.requireDirectory(serverId).acceptAgent(agent);
  }

  /** Takes an agent fetched by id, so its pane can show it whether it is active or archived. */
  acceptFetchedAgent(serverId: string, fetched: FetchAgentsEntry): Agent {
    return this.requireDirectory(serverId).acceptFetchedAgent(fetched);
  }

  tryAcceptAgentSnapshot(serverId: string, agent: Agent): Agent | null {
    return this.directorySyncByServer.get(serverId)?.acceptAgent(agent) ?? null;
  }

  archiveAgentSnapshot(serverId: string, agentId: string, archivedAt: string): void {
    this.requireDirectory(serverId).archiveAgent(agentId, archivedAt);
  }

  private async refreshDirectoryForPendingArchives(serverId: string): Promise<void> {
    const directory = this.directorySyncByServer.get(serverId);
    if (!directory) return;
    await directory.waitForPendingDemandRefresh().catch(() => undefined);
    if (this.agentArchiveReconciler.hasPendingForServer(serverId)) {
      await directory.refreshAgents();
    }
  }

  private async reconcilePendingArchivesAfterReconnect(serverId: string): Promise<void> {
    await this.refreshDirectoryForPendingArchives(serverId).catch(() => undefined);
    if (isHostRuntimeConnected(this.getSnapshot(serverId))) {
      this.agentArchiveReconciler.flushForServer(serverId);
    }
  }

  setAgentArchiveDesired(
    serverId: string,
    agentId: string,
    desired: AgentArchiveDesiredState,
    options?: SetAgentArchiveDesiredOptions,
  ): number {
    return this.agentArchiveReconciler.setDesired(serverId, agentId, desired, options);
  }

  setAgentArchiveDesiredBatch(
    items: readonly SetAgentArchiveDesiredBatchItem[],
    options?: { immediate?: boolean },
  ): void {
    this.agentArchiveReconciler.setDesiredBatch(items, options);
  }

  whenAgentArchiveSettled(serverId: string, agentId: string): Promise<void> {
    return this.agentArchiveReconciler.whenSettled(serverId, agentId);
  }

  /**
   * Optimistically archives provider subagents for a parent agent using the host's active client
   * and capability flags, falling back to local hide on daemons before `providerSubagentArchive`.
   */
  archiveProviderSubagents(
    serverId: string,
    parentAgentId: string,
    subagentIds: readonly string[],
    options?: { parentSubagentId?: string | null },
  ): Promise<ArchiveProviderSubagentsOptimisticResult> {
    const session = useSessionStore.getState().sessions[serverId];
    return archiveProviderSubagentsOptimistic({
      client: this.getClient(serverId) ?? session?.client ?? null,
      supportsProviderSubagentArchive:
        session?.serverInfo?.features?.providerSubagentArchive === true,
      serverId,
      parentAgentId,
      subagentIds,
      parentSubagentId: options?.parentSubagentId,
    });
  }

  flushAgentArchives(): void {
    this.agentArchiveReconciler.flush();
  }

  isAgentArchiving(serverId: string, agentId: string): boolean {
    return this.agentArchiveReconciler.isArchiving(serverId, agentId);
  }

  isAgentUnarchiving(serverId: string, agentId: string): boolean {
    return this.agentArchiveReconciler.isUnarchiving(serverId, agentId);
  }

  getPendingArchiveAgentKeys(): ReadonlySet<string> {
    return this.agentArchiveReconciler.getPendingArchiveKeys();
  }

  subscribeAgentArchive(listener: () => void): () => void {
    return this.agentArchiveReconciler.subscribe(listener);
  }

  dispose(): void {
    this.beforeUnloadCleanup?.();
    this.agentArchiveReconciler.dispose();
  }

  restoreAgentSnapshot(serverId: string, agentId: string, agent: Agent | undefined): void {
    const directory = this.requireDirectory(serverId);
    if (agent) directory.acceptAgent(agent);
    else directory.removeAgent(agentId);
  }

  acceptWorkspaceSnapshots(serverId: string, workspaces: readonly WorkspaceDescriptor[]): void {
    this.requireDirectory(serverId).acceptWorkspaces(workspaces);
  }

  acceptProjectSnapshot(serverId: string, project: ProjectDescriptor): void {
    this.requireDirectory(serverId).acceptProject(project);
  }

  removeWorkspaceSnapshot(serverId: string, workspaceId: string): void {
    this.requireDirectory(serverId).removeWorkspace(workspaceId);
  }

  private requireDirectory(serverId: string): DirectorySync {
    const directory = this.directorySyncByServer.get(serverId);
    if (!directory) throw new Error(`Unknown host runtime for serverId ${serverId}`);
    return directory;
  }

  getSnapshot(serverId: string): HostRuntimeSnapshot | null {
    return this.controllers.get(serverId)?.getSnapshot() ?? null;
  }

  getConnectionStatusSince(serverId: string): number | null {
    return this.connectionStatusStartedAtByServer.get(serverId) ?? null;
  }

  getVersion(): number {
    return this.version;
  }

  getClient(serverId: string): DaemonClient | null {
    return this.controllers.get(serverId)?.getClient() ?? null;
  }

  subscribe(serverId: string, listener: () => void): () => void {
    const existing = this.serverListeners.get(serverId) ?? new Set<() => void>();
    existing.add(listener);
    this.serverListeners.set(serverId, existing);
    return () => {
      const set = this.serverListeners.get(serverId);
      if (!set) {
        return;
      }
      set.delete(listener);
      if (set.size === 0) {
        this.serverListeners.delete(serverId);
      }
    };
  }

  subscribeAll(listener: () => void): () => void {
    this.globalListeners.add(listener);
    return () => {
      this.globalListeners.delete(listener);
    };
  }

  getEarliestOnlineHostServerId(): string | null {
    let earliestServerId: string | null = null;
    let earliestOnlineAt: string | null = null;
    for (const host of this.hosts) {
      const snapshot = this.getSnapshot(host.serverId);
      if (!isHostRuntimeConnected(snapshot) || !snapshot?.lastOnlineAt) continue;
      if (!earliestOnlineAt || snapshot.lastOnlineAt < earliestOnlineAt) {
        earliestOnlineAt = snapshot.lastOnlineAt;
        earliestServerId = host.serverId;
      }
    }
    return earliestServerId;
  }

  ensureConnectedAll(options?: { verify?: boolean }): void {
    for (const controller of this.controllers.values()) {
      controller.ensureConnected(options);
    }
  }

  ensureConnected(serverId: string, options?: { verify?: boolean }): void {
    this.controllers.get(serverId)?.ensureConnected(options);
  }

  refreshConnection(serverId: string): Promise<void> {
    return this.controllers.get(serverId)?.refreshConnection() ?? Promise.resolve();
  }

  repairConnection(serverId: string): Promise<void> {
    return this.controllers.get(serverId)?.repairConnection() ?? Promise.resolve();
  }

  setAppVisible(visible: boolean): void {
    // Navigation and provider remounts can repeat the current visibility state.
    // Only a foreground transition needs a liveness check of established hosts.
    if (this.appVisible === visible) return;
    this.appVisible = visible;
    // Keep normal reconnect backoff running while hidden, for as long as the OS
    // lets us execute. Foregrounding bypasses that backoff without closing healthy sockets.
    if (!visible) {
      this.agentArchiveReconciler.flush();
      void this.replicaCache.flush();
      return;
    }

    this.ensureConnectedAll({ verify: true });
    this.heldMessages.flushAll();
  }

  /** Retire this client's sessions without forgetting pairing authority or stopping host work. */
  async closeClientSessions(): Promise<void> {
    this.setAppVisible(false);
    const stopped = [...this.controllers.values()].map((controller) => controller.stop());
    this.setHostsAndSync([]);
    await Promise.all(stopped);
    await this.replicaCache.flush();
  }

  runProbeCycleNow(serverId?: string, options?: { clearRefusals?: boolean }): Promise<void> {
    if (serverId) {
      return this.controllers.get(serverId)?.runProbeCycleNow(options) ?? Promise.resolve();
    }
    return Promise.all(
      Array.from(this.controllers.values(), (controller) => controller.runProbeCycleNow(options)),
    ).then(() => undefined);
  }

  /** Cached directory data is not a canonical snapshot of the current connection. */
  hasCurrentAgentSnapshot(serverId: string): boolean {
    return this.directorySyncByServer.get(serverId)?.hasCurrentAgentSnapshot() ?? false;
  }

  probeNowIfUnconnected(serverId: string): Promise<void> {
    return this.controllers.get(serverId)?.probeNowIfUnconnected() ?? Promise.resolve();
  }

  async refreshAgentDirectory(
    input: AgentDirectoryRefreshInput,
  ): Promise<RefreshAgentDirectoryResult> {
    const directory = this.directorySyncByServer.get(input.serverId);
    if (!directory) throw new Error(`Unknown host runtime for serverId ${input.serverId}`);
    return directory.refreshAgents(input);
  }

  async refreshWorkspaceDirectory(input: { serverId: string; subscribe?: boolean }): Promise<void> {
    const directory = this.directorySyncByServer.get(input.serverId);
    if (!directory) throw new Error(`Unknown host runtime for serverId ${input.serverId}`);
    await directory.refreshWorkspaces({ subscribe: input.subscribe });
  }

  async refreshWorkspaceScripts(input: { serverId: string; workspaceId: string }): Promise<void> {
    const directory = this.directorySyncByServer.get(input.serverId);
    if (!directory) throw new Error(`Unknown host runtime for serverId ${input.serverId}`);
    await directory.refreshWorkspaceScripts(input.workspaceId);
  }

  async refreshDirectories(serverId: string): Promise<void> {
    const directory = this.directorySyncByServer.get(serverId);
    if (!directory) throw new Error(`Unknown host runtime for serverId ${serverId}`);
    await directory.refreshDemand();
  }

  acquireDirectoryDemand(serverId: string): () => void {
    const directory = this.directorySyncByServer.get(serverId);
    if (!directory) return () => undefined;
    const source = {};
    directory.setDemand(source, true);
    return () => directory.setDemand(source, false);
  }

  acquireScriptStatusDemand(serverId: string, workspaceId: string): () => void {
    const directory = this.directorySyncByServer.get(serverId);
    if (!directory) return () => undefined;
    const source = {};
    directory.setScriptStatusDemand(source, workspaceId);
    return () => directory.setScriptStatusDemand(source, null);
  }

  async prepareAgentRoute(serverId: string, agentId: string): Promise<void> {
    const directory = this.directorySyncByServer.get(serverId);
    if (!directory) throw new Error(`Unknown host runtime for serverId ${serverId}`);
    await directory.prepareAgentRoute(agentId);
  }

  async prepareWorkspaceRoute(serverId: string, workspaceId: string): Promise<void> {
    const directory = this.directorySyncByServer.get(serverId);
    if (!directory) throw new Error(`Unknown host runtime for serverId ${serverId}`);
    await directory.prepareWorkspaceRoute(workspaceId);
  }

  async prepareAgentTimeline(serverId: string, agentId: string): Promise<void> {
    const replica = this.timelineReplicaByServer.get(serverId);
    if (!replica) throw new Error(`Unknown host runtime for serverId ${serverId}`);
    await replica.prepare(agentId);
  }

  private timelineStorage(serverId: string, directory: DirectorySync) {
    return {
      readTimeline: this.replicaCache.readTimeline.bind(this.replicaCache),
      commitTimeline: this.replicaCache.commitTimeline.bind(this.replicaCache),
      revokeTimeline: (_serverId: string, agentId: string) => {
        if (this.directorySyncByServer.get(serverId) !== directory) return;
        directory.removeAgent(agentId);
        this.replicaCache.deleteTimeline(serverId, agentId);
      },
      captureTimeline: (_serverId: string, agentId: string) => {
        const accepted = directory.captureTimelineAcceptance(agentId);
        return () => this.directorySyncByServer.get(serverId) === directory && accepted();
      },
    };
  }

  async fetchAgentTimelinePage(
    serverId: string,
    agentId: string,
    request: Parameters<DaemonClient["fetchAgentTimeline"]>[1],
    options?: TimelineFetchOptions,
  ): Promise<{
    page: Awaited<ReturnType<DaemonClient["fetchAgentTimeline"]>>;
    outcome: TimelineSettledOutcome;
  }> {
    const directory = this.directorySyncByServer.get(serverId);
    if (!directory) throw new Error(`Unknown host runtime for serverId ${serverId}`);
    const owner = useSessionStore.getState().sessions[serverId]?.viewedTimelineSync;
    // A page served before a rewind this client applied is asked for again. Seqs only grow within
    // an epoch, so the next page includes the rewind unless another one landed meanwhile.
    let supersededAttempts = 0;
    for (let attempt = 1; ; attempt += 1) {
      let page: Awaited<ReturnType<DaemonClient["fetchAgentTimeline"]>>;
      try {
        page = await directory.fetchTimeline(agentId, request, options);
      } catch (error) {
        // A live update for this chat landed while the page was in flight, so the page no longer
        // describes it. That is not a failure to load the chat: ask again for a current one.
        if (
          error instanceof DirectoryRefreshSupersededError &&
          this.directorySyncByServer.get(serverId) === directory &&
          (supersededAttempts += 1) < MAX_SUPERSEDED_TIMELINE_FETCH_ATTEMPTS
        ) {
          attempt -= 1;
          continue;
        }
        throw error;
      }
      if (this.directorySyncByServer.get(serverId) !== directory) {
        throw new Error("Timeline response belongs to a removed host");
      }
      if (!owner || useSessionStore.getState().sessions[serverId]?.viewedTimelineSync !== owner) {
        return { page, outcome: "discarded" };
      }
      const outcome = owner.applyTimelineResponse(page, options);
      if (outcome !== "stale") return { page, outcome };
      if (attempt === MAX_STALE_TIMELINE_PAGE_ATTEMPTS) {
        throw new Error(`Timeline page for ${agentId} stayed behind a rewind`);
      }
    }
  }

  async fetchAgentTimeline(
    serverId: string,
    agentId: string,
    request: Parameters<DaemonClient["fetchAgentTimeline"]>[1],
  ): Promise<Awaited<ReturnType<DaemonClient["fetchAgentTimeline"]>>> {
    const { page } = await this.fetchAgentTimelinePage(serverId, agentId, request);
    return page;
  }

  /** Reads the latest rows again and shows them in place of everything the chat has loaded. */
  async replaceAgentTimeline(serverId: string, agentId: string): Promise<void> {
    const { outcome } = await this.fetchAgentTimelinePage(
      serverId,
      agentId,
      planTimelineTailFetch(),
      { fresh: true, replaceLoaded: true },
    );
    // A chat that is not held in memory takes no page, so its saved copy goes instead.
    if (outcome === "discarded") this.replicaCache.deleteTimeline(serverId, agentId);
  }

  createViewedTimelineOwner(
    serverId: string,
    ports: ViewedTimelineOwnerPorts,
  ): ViewedTimelineOwner {
    const directory = this.directorySyncByServer.get(serverId);
    if (!directory) throw new Error(`Unknown host runtime for serverId ${serverId}`);
    const replica = this.timelineReplicaByServer.get(serverId);
    if (!replica) throw new Error(`Unknown host runtime for serverId ${serverId}`);
    return createViewedTimelineOwner({
      serverId,
      replica,
      replaceDemandedAgentIds: (agentIds) => directory.setAgentRouteDemand(agentIds),
      applyTurnLiveness: (agentId, transitions) =>
        directory.applyAgentTurnLiveness(agentId, transitions),
      ports: {
        ...ports,
        observe: (agentIds, cursors) => {
          const keepAgents = directory.captureSubscribedAgents(agentIds);
          const observation = ports.observe(agentIds, cursors);
          return {
            ready: observation.ready.then((answer) => {
              if (answer?.agents) keepAgents(answer.agents);
              return answer;
            }),
            release: () => observation.release(),
          };
        },
      },
    });
  }

  private emit(serverId: string): void {
    this.version += 1;
    const listeners = this.serverListeners.get(serverId);
    if (!listeners) {
      for (const listener of this.globalListeners) {
        listener();
      }
      return;
    }
    for (const listener of listeners) {
      listener();
    }
    for (const listener of this.globalListeners) {
      listener();
    }
  }
}

let singletonHostRuntimeStore: HostRuntimeStore | null = null;
const HOST_RUNTIME_STORE_GLOBAL_KEY = "__paseoHostRuntimeStore";

/** Composition before the first application consumer; never replace a live registry. */
export function installHostRuntimeStore(store: HostRuntimeStore): void {
  if (singletonHostRuntimeStore || Reflect.get(globalThis, HOST_RUNTIME_STORE_GLOBAL_KEY))
    throw new Error("HOST_RUNTIME_ALREADY_INSTALLED");
  singletonHostRuntimeStore = store;
  registerAccountPairingCleanup((token, done) => store.removeAccountHosts(token, done));
  Reflect.set(globalThis, HOST_RUNTIME_STORE_GLOBAL_KEY, store);
}

export function getHostRuntimeStore(): HostRuntimeStore {
  if (singletonHostRuntimeStore) {
    return singletonHostRuntimeStore;
  }

  const existing = Reflect.get(globalThis, HOST_RUNTIME_STORE_GLOBAL_KEY);
  if (existing instanceof HostRuntimeStore) {
    singletonHostRuntimeStore = existing;
    registerAccountPairingCleanup((token, done) => existing.removeAccountHosts(token, done));
    return existing;
  }

  singletonHostRuntimeStore = new HostRuntimeStore();
  const store = singletonHostRuntimeStore;
  registerAccountPairingCleanup((token, done) => store.removeAccountHosts(token, done));
  Reflect.set(globalThis, HOST_RUNTIME_STORE_GLOBAL_KEY, singletonHostRuntimeStore);
  return singletonHostRuntimeStore;
}

export function getHostRuntimeConnectionStatusSince(serverId: string): number | null {
  return getHostRuntimeStore().getConnectionStatusSince(serverId);
}

const HostRuntimeStoreContext = createContext<HostRuntimeStore | null>(null);

export function HostRuntimeStoreProvider({
  store,
  children,
}: {
  store: HostRuntimeStore;
  children: ReactNode;
}) {
  return createElement(HostRuntimeStoreContext.Provider, { value: store }, children);
}

export function useHostRuntimeStore(): HostRuntimeStore {
  return useContext(HostRuntimeStoreContext) ?? getHostRuntimeStore();
}

export function useHostRuntimeSnapshot(serverId: string): HostRuntimeSnapshot | null {
  const store = useHostRuntimeStore();
  return useSyncExternalStore(
    (onStoreChange) => store.subscribe(serverId, onStoreChange),
    () => store.getSnapshot(serverId),
    () => store.getSnapshot(serverId),
  );
}

export function useHostRuntimeClient(serverId: string): DaemonClient | null {
  const store = useHostRuntimeStore();
  return useSyncExternalStore(
    (onStoreChange) => store.subscribe(serverId, onStoreChange),
    () => store.getSnapshot(serverId)?.client ?? null,
    () => store.getSnapshot(serverId)?.client ?? null,
  );
}

/** The route in use, without the re-render every latency probe causes on the whole snapshot. */
export function useHostRuntimeActiveConnection(
  serverId: string,
): HostRuntimeSnapshot["activeConnection"] {
  const store = useHostRuntimeStore();
  const read = () => store.getSnapshot(serverId)?.activeConnection ?? null;
  return useSyncExternalStore(
    (onStoreChange) => store.subscribe(serverId, onStoreChange),
    read,
    read,
  );
}

export function useHostRuntimeIsConnected(serverId: string): boolean {
  const store = useHostRuntimeStore();
  return useSyncExternalStore(
    (onStoreChange) => store.subscribe(serverId, onStoreChange),
    () => isHostRuntimeConnected(store.getSnapshot(serverId)),
    () => isHostRuntimeConnected(store.getSnapshot(serverId)),
  );
}

export function useHostRuntimeConnectionStatus(serverId: string): HostRuntimeConnectionStatus {
  const store = useHostRuntimeStore();
  return useSyncExternalStore(
    (onStoreChange) => store.subscribe(serverId, onStoreChange),
    () => store.getSnapshot(serverId)?.connectionStatus ?? "connecting",
    () => store.getSnapshot(serverId)?.connectionStatus ?? "connecting",
  );
}

export function useHostRuntimeConnectionStatuses(
  serverIds: readonly string[],
): ReadonlyMap<string, HostRuntimeConnectionStatus> {
  "use no memo";
  // Preserve the explicit version dependency: snapshots change while serverIds stays stable.
  const store = getHostRuntimeStore();
  // The snapshot is the statuses themselves, joined into a string so React compares by
  // value. A version counter read only for reactivity is dropped by the React Compiler.
  const readStatuses = () =>
    serverIds
      .map((serverId) => store.getSnapshot(serverId)?.connectionStatus ?? "connecting")
      .join("\n");
  const statuses = useSyncExternalStore(
    (onStoreChange) => store.subscribeAll(onStoreChange),
    readStatuses,
    readStatuses,
  );

  return useMemo(() => {
    const values = statuses.split("\n") as HostRuntimeConnectionStatus[];
    return new Map(serverIds.map((serverId, index) => [serverId, values[index]]));
  }, [serverIds, statuses]);
}

/** The hosts whose first connection attempt has not ended yet; a host retrying later is not one. */
export function useHostsOnFirstConnection(serverIds: readonly string[]): ReadonlySet<string> {
  const store = getHostRuntimeStore();
  const readFirstConnecting = () =>
    serverIds
      .filter((serverId) => !store.getSnapshot(serverId)?.hasEverSettledConnection)
      .join("\n");
  const firstConnecting = useSyncExternalStore(
    (onStoreChange) => store.subscribeAll(onStoreChange),
    readFirstConnecting,
    readFirstConnecting,
  );
  return useMemo(
    () => new Set(firstConnecting === "" ? [] : firstConnecting.split("\n")),
    [firstConnecting],
  );
}

export function useHostRuntimeLastError(serverId: string): string | null {
  const store = getHostRuntimeStore();
  return useSyncExternalStore(
    (onStoreChange) => store.subscribe(serverId, onStoreChange),
    () => store.getSnapshot(serverId)?.lastError ?? null,
    () => store.getSnapshot(serverId)?.lastError ?? null,
  );
}

export function useHostRuntimeConnectionWarnings(
  serverIds: readonly string[],
): ReadonlySet<string> {
  const store = getHostRuntimeStore();
  const readWarnings = () =>
    serverIds
      .map((serverId) =>
        shouldShowHostRuntimeConnectionWarning(store.getSnapshot(serverId)) ? "1" : "0",
      )
      .join("");
  const warnings = useSyncExternalStore(
    (onStoreChange) => store.subscribeAll(onStoreChange),
    readWarnings,
    readWarnings,
  );
  return useMemo(
    () => new Set(serverIds.filter((_serverId, index) => warnings[index] === "1")),
    [serverIds, warnings],
  );
}

export function useHostRuntimeIsInitialConnectionPending(serverId: string): boolean {
  const store = getHostRuntimeStore();
  const readPending = () => {
    const snapshot = store.getSnapshot(serverId);
    return snapshot === null || snapshot.isInitialConnectionPending === true;
  };
  return useSyncExternalStore(
    (onStoreChange) => store.subscribe(serverId, onStoreChange),
    readPending,
    readPending,
  );
}

export function useHostRuntimeHelloRejection(serverId: string): DaemonHelloRejection | null {
  const store = getHostRuntimeStore();
  return useSyncExternalStore(
    (onStoreChange) => store.subscribe(serverId, onStoreChange),
    () => store.getSnapshot(serverId)?.helloRejection ?? null,
    () => store.getSnapshot(serverId)?.helloRejection ?? null,
  );
}

export function useHostRuntimeAgentDirectoryStatus(
  serverId: string,
): HostRuntimeAgentDirectoryStatus {
  const store = getHostRuntimeStore();
  return useSyncExternalStore(
    (onStoreChange) => store.subscribe(serverId, onStoreChange),
    () => store.getSnapshot(serverId)?.agentDirectoryStatus ?? "idle",
    () => store.getSnapshot(serverId)?.agentDirectoryStatus ?? "idle",
  );
}

export function useHostRuntimeIsDirectoryLoading(serverId: string): boolean {
  const store = getHostRuntimeStore();
  return useSyncExternalStore(
    (onStoreChange) => store.subscribe(serverId, onStoreChange),
    () => isHostRuntimeDirectoryLoading(store.getSnapshot(serverId)),
    () => isHostRuntimeDirectoryLoading(store.getSnapshot(serverId)),
  );
}

export function useHosts(): HostProfile[] {
  const store = getHostRuntimeStore();
  return useSyncExternalStore(
    (onStoreChange) => store.subscribeHostList(onStoreChange),
    () => store.getHosts(),
    () => store.getHosts(),
  );
}

export function useHostRegistryStatus(): HostRegistryStatus {
  const store = getHostRuntimeStore();
  return useSyncExternalStore(
    (onStoreChange) => store.subscribeHostList(onStoreChange),
    () => store.getHostRegistryStatus(),
    () => store.getHostRegistryStatus(),
  );
}

export function useHostRegistryLoaded(): boolean {
  const store = getHostRuntimeStore();
  return useSyncExternalStore(
    (onStoreChange) => store.subscribeHostList(onStoreChange),
    () => store.isHostRegistryLoaded(),
    () => store.isHostRegistryLoaded(),
  );
}

export interface HostEnrollmentInput {
  invitation: OwnerEnrollmentInvitation;
  enroll(): Promise<{ serverId: string; label: string; offer: OwnerConnectionOffer }>;
  label?: string;
}

export function useHostConfirmation(): {
  pending: HostConfirmationRequest | null;
  answer: (approved: boolean) => void;
} {
  const store = getHostRuntimeStore();
  const pending = useSyncExternalStore(
    (onStoreChange) => store.subscribeHostConfirmation(onStoreChange),
    () => store.getPendingHostConfirmation(),
    () => store.getPendingHostConfirmation(),
  );
  // The answer is bound to the request this render shows, so a tap never
  // answers a request that replaced it.
  return useMemo(
    () => ({
      pending,
      answer: (approved: boolean) => {
        if (pending) store.answerHostConfirmation(pending.id, approved);
      },
    }),
    [pending, store],
  );
}

export type HostPasswordSubmissionResult =
  | { status: "online" }
  | { status: "rejected"; rejection: DaemonHelloRejection }
  | { status: "failed"; message: string };

export interface HostMutations {
  beginLinkPairing: () => LinkPairing;
  enrollHost: (input: HostEnrollmentInput) => Promise<HostProfile>;
  repairAccountConnection: HostRuntimeStore["repairAccountConnection"];
  enrollAccountHost: HostRuntimeStore["enrollAccountHost"];
  upsertDirectConnection: (input: {
    serverId: string;
    endpoint: string;
    useTls?: boolean;
    password?: string;
    label?: string;
  }) => Promise<HostProfile>;
  probeAndUpsertDirectConnection: (input: {
    endpoint: string;
    useTls?: boolean;
    password?: string;
    label?: string;
  }) => Promise<{
    profile: HostProfile;
    serverId: string;
    hostname: string | null;
    platform?: HostPlatform | null;
  }>;
  probeAndUpsertRemoteSshConnection: (input: {
    host: string;
    sshPort?: number;
    daemonPort?: number;
    password?: string;
    label?: string;
  }) => Promise<{
    profile: HostProfile;
    serverId: string;
    hostname: string | null;
    platform?: HostPlatform | null;
  }>;
  upsertRelayConnection: (input: {
    serverId: string;
    relayEndpoint: string;
    useTls?: boolean;
    daemonPublicKeyB64: string;
    label?: string;
    platform?: HostPlatform | null;
    password?: string;
  }) => Promise<HostProfile>;
  upsertConnectionFromOffer: (offer: ConnectionOffer, label?: string) => Promise<HostProfile>;
  upsertConnectionFromOfferUrl: (
    offerUrlOrFragment: string,
    label?: string,
    password?: string,
    source?: LinkSource,
  ) => Promise<HostProfile>;
  probeAndUpsertConnectionFromOfferUrl: (
    offerUrlOrFragment: string,
    password?: string,
  ) => Promise<{ profile: HostProfile; serverId: string; hostname: string | null }>;
  renameHost: (serverId: string, label: string) => Promise<void>;
  setHostPassword: (serverId: string, password: string) => Promise<void>;
  submitHostPassword: (serverId: string, password: string) => Promise<HostPasswordSubmissionResult>;
  setHostColor: (serverId: string, color: HostColor) => Promise<void>;
  setHostIcon: (serverId: string, icon: HostIcon | null) => Promise<void>;
  setHostBadgeDisplay: (serverId: string, badgeDisplay: HostBadgeDisplay) => Promise<void>;
  removeHost: (serverId: string) => Promise<void>;
  removeConnection: (serverId: string, connectionId: string) => Promise<void>;
}

export function useHostMutations(): HostMutations {
  const store = getHostRuntimeStore();
  return useMemo(
    () => ({
      beginLinkPairing: () => store.beginLinkPairing(),
      enrollHost: (input) => store.enrollHost(input),
      enrollAccountHost: (input) => store.enrollAccountHost(input),
      repairAccountConnection: (input) => store.repairAccountConnection(input),
      upsertDirectConnection: (input) => store.upsertDirectConnection(input),
      probeAndUpsertDirectConnection: (input) => store.probeAndUpsertDirectConnection(input),
      probeAndUpsertRemoteSshConnection: (input) => store.probeAndUpsertRemoteSshConnection(input),
      upsertRelayConnection: (input) => store.upsertRelayConnection(input),
      upsertConnectionFromOffer: (offer, label) => store.upsertConnectionFromOffer(offer, label),
      upsertConnectionFromOfferUrl: (url, label, password, source) =>
        store.upsertConnectionFromOfferUrl(url, label, password, source),
      probeAndUpsertConnectionFromOfferUrl: (url, password) =>
        store.probeAndUpsertConnectionFromOfferUrl(url, password),
      renameHost: (serverId, label) => store.renameHost(serverId, label),
      setHostPassword: (serverId, password) => store.setHostPassword(serverId, password),
      submitHostPassword: (serverId, password) => store.submitHostPassword(serverId, password),
      setHostColor: (serverId, color) => store.setHostColor(serverId, color),
      setHostIcon: (serverId, icon) => store.setHostIcon(serverId, icon),
      setHostBadgeDisplay: (serverId, badgeDisplay) =>
        store.setHostBadgeDisplay(serverId, badgeDisplay),
      removeHost: (serverId) => store.removeHost(serverId),
      removeConnection: (serverId, connectionId) => store.removeConnection(serverId, connectionId),
    }),
    [store],
  );
}
