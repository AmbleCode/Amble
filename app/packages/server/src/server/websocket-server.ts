// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { withBothLabelNamesDeep } from "@getpaseo/protocol/amble-labels";
import { fromAmbleWire } from "@getpaseo/protocol/amble-wire-names";
import type { BotNotifyLevel } from "@getpaseo/protocol/bot-runtime";
import { botNotificationMuted } from "../features/agent-session/bots/runtime/bot-notify.js";
import type { LanguageServices } from "../features/app-development/language-services/index.js";
import { resolveDesktopUpdateBridgeClient } from "./session/daemon/desktop-update-bridge-client.js";
import { createCrossHostToolAccess } from "../features/cross-host/cross-host-tools/index.js";
import { LRUCache } from "lru-cache";
import {
  managerFeatures,
  prepareSharedQueueManagerPrompt,
} from "../features/manager-suite/manager-host/index.js";
import {
  freezeGitToolsQualification,
  gitToolsExecutionAvailable,
  gitToolsReleaseAllows,
} from "../features/workspaces/git-tools/index.js";
import { isPeerCoordinationEnabled } from "./peer/feature-gate.js";
import {
  createHostAgentStartGate,
  createInitialPromptHold,
} from "../features/queueing/agent-limit/index.js";
import type { PeerRuntime } from "./peer/runtime.js";
import {
  MainThreadActivity,
  startMainThreadStallMonitor,
  type MainThreadStallMonitor,
} from "../features/diagnostics/main-thread-stalls/index.js";
import {
  finishRequestTimings,
  RequestTimings,
  tracksRequestPhases,
} from "./request-timings/index.js";
import { withoutDesktopControl } from "@getpaseo/protocol/desktop-control-compat";
import { withoutPermissionsManage } from "@getpaseo/protocol/permissions-manage-compat";
import {
  FrameTransport,
  FrameTransportProtocolError,
  type FrameCodec,
} from "@getpaseo/protocol/frame-transport";
import { createNodeDeflateRawCodec } from "@getpaseo/protocol/node-frame-codec";
import { type WorkspaceRuntimeStore } from "./workspace-runtime-store/index.js";
import { getParentAgentIdFromLabels } from "@getpaseo/protocol/agent-labels";
import {
  createAgentMessageDelivery,
  createKeepsSteering,
  createMemoryAgentMessageQueueStore,
  type AgentMessageDelivery,
  type AgentMessageQueueStore,
} from "./agent/agent-messages/index.js";
import { createAgentQueueBackend, type AgentQueueBackend } from "./session/agent-queue-source.js";
import { createArchiveHeads, type ArchiveHeads } from "./archive/index.js";
import {
  sendPreparedPromptToAgent,
  waitForAgentRunStartWithTimeout,
  waitForQueuedRunStart,
} from "./agent/agent-prompt.js";
import { runQueuedProviderSwitch } from "./agent/provider-switch-turn.js";
import { ensureUnarchivedAgentLoaded, loadAgentHistory } from "./agent/agent-loading.js";
import { createQueuedModeActorVerifier } from "../features/agent-session/agent-mode-guard/index.js";
import { createToolHosts } from "./agent/host-operations/index.js";
import {
  ambleKnownOutside,
  outsideSteeringFor,
} from "../features/safety/amble-permissions/index.js";
import type { PaseoMcpServer } from "./mcp-server/index.js";
import { botsWireToCurrent } from "@getpaseo/protocol/bots-compat-aliases";
import { DaemonLinkEndpoint, VirtualHostSocket } from "./connected-hosts/index.js";
import { ConnectedHosts } from "./connected-hosts/index.js";
import {
  buildConnectedClientsSnapshot,
  createConnectedClientsNotifier,
  type ConnectedClientIdentity,
  type ConnectedClientRecord,
} from "./connected-clients.js";
import type { TunnelManager } from "./tunnels/index.js";
import { stat } from "node:fs/promises";
import {
  createWorkspaceBaseBranchService,
  type WorkspaceBaseBranchService,
} from "./session/workspace-base-branch/service.js";
import {
  KNOWN_HELLO_REJECTED_REASONS,
  type CreationSnapshot,
  type KnownHelloRejectedReason,
  type WSHelloRejectedMessage,
} from "@getpaseo/protocol/messages";
import type { FileObserver } from "./file-explorer/observer.js";
import type { ProjectConfigStore } from "../utils/paseo-config-file.js";
import { CreationService } from "./creation/index.js";
import { MessageReceipts } from "./message-receipts/index.js";
import { WebSocket, WebSocketServer } from "ws";
import type { IncomingMessage, Server as HTTPServer } from "http";
import { join } from "path";
import {
  SharedPendingQueue,
  SharedQueuePersistence,
} from "../features/queueing/shared-queue/index.js";
import {
  VideoThumbnailCache,
  supportsVideoThumbnails,
} from "../features/remote-desktop/video-thumbnails/index.js";
import {
  createQueuedMessageDetails,
  type QueuedMessageDetailsStore,
} from "../features/queueing/host-queue/details.js";
import { assertRemoteTurnAuthority } from "../features/models/model-lending/remote-turn-authority.js";
import { createQueueRetry } from "../features/queueing/host-queue/retry.js";
import {
  createQueuedTurnOptions,
  type QueuedTurnOptions,
} from "../features/queueing/host-queue/turn-options.js";
import { createPreLoadSaves, type PreLoadSaves } from "../features/queueing/pre-load-save/index.js";
import { queuedRunOptions } from "../features/queueing/host-queue/task-mode.js";
import { SharedQueueStaging } from "../features/queueing/shared-queue/staging.js";
import {
  createSubmittedCheck,
  sharedQueueMessageId,
} from "../features/queueing/shared-queue/submitted.js";
import { sendPromptToAgent } from "./agent/agent-prompt.js";
import { buildAgentPrompt } from "./agent/prompt-attachments.js";
import { getCachedHostMachineKind } from "./host-machine-kind.js";
import { getHostName } from "./host-name.js";
import { resolveDaemonHostDisplayName } from "../utils/host-display-name.js";
import { resolveDaemonPlatform } from "../utils/host-platform.js";
import { randomUUID } from "node:crypto";
import { monitorEventLoopDelay } from "node:perf_hooks";
import type {
  AgentAttentionEvent,
  AgentManager,
  AgentMetricsSnapshot,
} from "./agent/agent-manager.js";
import type { AgentStorage } from "./agent/agent-storage.js";
import type { DownloadTokenStore } from "./file-download/token-store.js";
import type { TerminalManager } from "../terminal/terminal-manager.js";
import type pino from "pino";
import type { ProjectRegistry, WorkspaceRegistry } from "./workspace-registry.js";
import {
  SidebarSyncService,
  createSidebarSyncFileStorage,
} from "../features/navigation/sidebar-sync/index.js";
import { rejectPreparseFrame } from "../features/pairing/session-admission/index.js";
import { withNotificationSender } from "../features/navigation/notification-avatars/index.js";
import { terminalAttentionTitle } from "./push/redact.js";
import { supportsHostApps } from "../features/remote-desktop/host-apps/index.js";
import { supportsProjectToolRegistration } from "../features/app-development/project-tools/index.js";
import { resolveDuoHelper } from "../features/app-development/native-app-preview/duo.js";
import type { HostProviderInstallation } from "../features/providers/provider-install/index.js";
import type { OwnerAccountTransferHost } from "../features/remote-routes/owner-account-transfer/index.js";
import { isOlderScreenControlApp } from "../features/remote-routes/remote-access/screen-control-compat.js";
import type { HostWake } from "../features/host-presence/host-wake/index.js";
import type { LockedHostService } from "../features/host-presence/locked-host/index.js";
import type { WebAccessService } from "../features/browser-access/web-access/index.js";
import type { ComputerUseService } from "../features/safety/computer-use/index.js";
import type { OwnerRoutes } from "@getpaseo/protocol/owner-route";
import type { AttestedViewingRoute } from "../features/remote-routes/remote-access-time/index.js";
import { ExistingOllamaModels } from "../features/models/local-model/index.js";
import { initializeWorkspaceEnvironmentsHost } from "../features/workspaces/workspace-environments/index.js";
import type { ProjectUpdate } from "./workspace-reconciliation-service.js";
import type { ScheduleService } from "./schedule/service.js";
import type { CheckoutDiffManager, CheckoutDiffMetrics } from "./checkout-diff-manager.js";
import { nativeDevelopmentServerFeatures } from "../features/native-builds/native-development-workflows/index.js";
import { applyHostEditionFeatures } from "../features/host-presence/host-distribution/index.js";
import {
  toWireDaemonConfig,
  type DaemonConfigStore,
  type MutableDaemonConfig,
} from "./daemon-config-store.js";
import {
  type RecoveredDatabaseNotice,
  type RestartRecoveryNotice,
  type ServerInfoStatusPayload,
  type ScriptStatusUpdateMessage,
  type SessionOutboundMessage,
  type WSHelloMessage,
  type WSInboundMessage,
  WSInboundMessageSchema,
  type ServerCapabilityState,
  type ServerCapabilities,
  type WSOutboundMessage,
  type WSTunnelHelloMessage,
  wrapSessionMessage,
} from "./messages.js";
import { NetworkTunnelService } from "./network-tunnel/index.js";
import {
  asUint8Array,
  decodeBinaryFrame,
  HOST_ROUTE_OPCODE,
  PluginFrameOpcode,
} from "@getpaseo/protocol/binary-frames/index";
import type { TerminalActivity } from "@getpaseo/protocol/terminal-activity";
import { MAX_WEBSOCKET_MESSAGE_BYTES } from "@getpaseo/protocol/websocket-message-limit";
import {
  safeParseSkippingUnknownVariants,
  type WirePath,
} from "@getpaseo/protocol/validation/unknown-variants";
import type { HostnamesConfig } from "./hostnames.js";
import { isHostnameAllowed } from "./hostnames.js";
import {
  Session,
  type SessionLifecycleIntent,
  type SessionOptions,
  type SessionRuntimeMetrics,
} from "./session.js";
import type { HubRelationshipManagement } from "./hub/relationship-controller.js";
import { WorkspaceSetupObservation } from "./workspace-setup-observation.js";
import { WorkspaceSetupRuntime } from "./workspace-setup-runtime.js";
import { WorkspaceArchiveOperations } from "./workspace-archive-operations.js";
import type { WorkspaceArchiveFactory } from "./workspace-archive/index.js";
import { ProjectIconStore } from "../utils/project-custom-icon.js";

/**
 * COMPAT(permissionsManage, desktopControl): older clients reject the whole message over a
 * permission name they do not know, so each name is left out for a client that cannot read it.
 */
function permissionsForClient(session: {
  supports(capability: string): boolean;
  getPermissions(): readonly string[];
}) {
  let message = { permissions: [...session.getPermissions()] };
  if (!session.supports(CLIENT_CAPS.permissionsManage)) message = withoutPermissionsManage(message);
  if (!session.supports(CLIENT_CAPS.desktopControl)) message = withoutDesktopControl(message);
  return message.permissions as DaemonPermission[];
}

function resolveWorkspaceArchiveOperations(
  operations: WorkspaceArchiveOperations | undefined,
): WorkspaceArchiveOperations {
  return operations ?? new WorkspaceArchiveOperations();
}

function resolveProjectIconStore(input: {
  store: ProjectIconStore | undefined;
  paseoHome: string;
  worktreesRoot: string | undefined;
}): ProjectIconStore {
  return (
    input.store ??
    new ProjectIconStore({
      paseoHome: input.paseoHome,
      worktreesRoot: input.worktreesRoot,
    })
  );
}

function resolveAgentMessageQueueStore(
  store: AgentMessageQueueStore | undefined,
): AgentMessageQueueStore {
  return store ?? createMemoryAgentMessageQueueStore();
}
import type { HubExecutionAgents } from "./hub/daemon-executions.js";
import { ProviderSnapshotManager } from "./agent/provider-snapshot-manager.js";
import { attachMutableProviderConfigOwner } from "./agent/mutable-provider-config-owner.js";
import type { ServiceProxySubsystem } from "./service-proxy.js";
import type {
  WorkspaceGitRuntimeSnapshot,
  WorkspaceGitService,
  WorkspaceGitServiceMetrics,
} from "./workspace-git-service.js";
import type { GitCommandRuntimeMetricsSnapshot } from "../utils/git-command-runtime-metrics.js";
import { snapshotGitCommandRuntimeMetrics } from "../utils/run-git-command.js";
import { sharedSuspendGapDetector, SuspendGapDetector } from "../utils/suspend-gap-detector.js";
import type { PluginNotificationDelivery } from "./plugins/notifications.js";
import { createPluginClientId, isPluginClientId } from "./plugins/plugin-session-identity.js";
import type { WorkspaceAutoName } from "./workspace-auto-name.js";
import { deriveProjectSlug } from "./workspace-git-metadata.js";
import { createWebPushSender } from "./push/web-push.js";
import {
  ACTIVE_DEVICE_WINDOW_MS,
  createPushNotifications,
  pushDeviceKey,
  type PushNotificationCoordination,
  type PushNotifications,
  type PushNotificationSender,
} from "./push/index.js";
import type { VoipRingService } from "./push/voip-ring.js";
import {
  createHostAppBadgeCounter,
  hostAppBadgeSources,
  type HostAppBadgeCounter,
} from "../features/navigation/notifications/badges/index.js";
import type { ScriptHealthState } from "./script-health-monitor.js";
import type { WorkspaceScriptRuntimeStore } from "./workspace-script-runtime-store.js";
import type { SpeechReadinessSnapshot, SpeechService } from "./speech/speech-runtime.js";
import type { VoiceCallerContext, VoiceSpeakHandler } from "./voice-types.js";
import {
  computeNotificationPlan,
  hasNotifiableAttentionContent,
  isPushEligibleAttentionReason,
  type ClientPresenceState,
  type NotificationPlan,
} from "./agent-attention-policy.js";
import {
  buildAgentAttentionNotificationPayload,
  findLatestPermissionRequest,
} from "@getpaseo/protocol/agent-attention-notification";
import { createGitHubService } from "../services/github-service.js";
import type { ForgeService } from "../services/forge-service.js";
import {
  extractHttpBearerToken,
  extractWsBearerProtocol,
  extractWsBearerToken,
  type DaemonAuthConfig,
  hasExternalForwardedClient,
  passwordSourceKeyForIp,
} from "./auth.js";
import {
  resolveDaemonPasswordStore,
  type DaemonPasswordStore,
} from "./auth/daemon-password-store.js";
import { isOwnerSocket } from "./owner-ipc.js";
import { resolveSessionAdmission } from "./session-admission-auth.js";
import {
  isLoopbackSocketAddress as isLoopbackAddress,
  refusesDirectSocket,
  survivesPasswordChange,
  endsOnPasswordRemoval,
  pendingSurvivesPasswordRemoval,
} from "../features/password-connections/index.js";
import {
  WebSocketRuntimeMetricsWindow,
  type WebSocketRuntimeCounters,
  type WebSocketRuntimeDiagnosticSnapshot,
} from "./websocket/runtime-metrics.js";
import { getProcessMemoryDiagnostics, getProcessUptimeSeconds } from "./process-diagnostics.js";
import {
  CLIENT_SHUTDOWN_RPC_REASON,
  normalizeClientRestartRpcReason,
} from "./lifecycle-reasons.js";
import { CLIENT_CAPS } from "@getpaseo/protocol/client-capabilities";
import { legacyLyreWireProviderIds } from "@getpaseo/protocol/lyre-wire-names";
import { HOST_ADDONS, type HostAddonId } from "@getpaseo/protocol/host-addons";

import type { SecurityMode } from "@getpaseo/relay/e2ee";
import type { BrowserToolsBroker } from "./browser-tools/broker.js";
import type { DaemonRuntimeConfig } from "./session/daemon/daemon-session.js";
import { DirectorySyncService } from "./directory-sync/index.js";
import {
  OWNER_PERMISSIONS,
  type DaemonPermission,
  type DeviceToggle,
} from "./authorization/index.js";
import type { WorkspaceLabelService } from "./workspace-labels/index.js";
import {
  APPLICATION_SOCKET_LEASE_CHECK_INTERVAL_MS,
  ApplicationSocketLease,
  MAX_PHYSICAL_SOCKET_BUFFERED_BYTES,
  outboundFrameByteLength,
  physicalSocketHasCapacity,
  sendBoundedPhysicalFrameAndWait,
  sendBoundedPhysicalFrame,
} from "./websocket/physical-socket.js";

const WS_CLOSE_DAEMON_AUTH_FAILED = 4401;
const WS_CLOSE_TRY_AGAIN_LATER = 1013;
// Give clients intermediate messages that count as progress during large transfers.
const DIRECT_WEBSOCKET_FRAME_BYTES = 512 * 1024;

import { allowsDesktopRelay } from "../features/remote-desktop/whole-desktop/index.js";
import type { ClientPreviewDiagnosticRecord } from "../features/mobile-viewer/client-preview/index.js";
import {
  managedVoiceUnavailable,
  type ManagedVoiceCapability,
} from "@getpaseo/protocol/managed-voice";
import type { ManagedVoiceDaily } from "@getpaseo/protocol/managed-voice-daily";
import type { ManagedVoiceRuntime } from "../features/voice/managed-voice/index.js";
import type { AppIdleRegistry } from "../features/preview-lifecycle/app-idle/index.js";
import type { AgentWorkflowAccess } from "../features/agent-session/agent-workflow-discovery/index.js";
import {
  botsSessionFeatureFlags,
  type BotsSessionServices,
} from "../features/agent-session/bots/session/index.js";
import { remoteModelHostFeatures } from "../features/models/remote-models/index.js";
import { implementedHostFeatures } from "../features/host-presence/update-notices/index.js";
import { MANAGED_NATIVE_ACCOUNT_PROVIDERS } from "../features/providers/provider-keys/index.js";
import type { AttestedViewingRoute as S2AttestedViewingRoute } from "../features/remote-routes/remote-access-time/index.js";
import {
  isTimeMeteredViewingRoute,
  isUnmeteredViewingRoute,
  resolveAttestedViewingRoute,
} from "../features/remote-routes/remote-access-time/index.js";
import { operatorPolicyServerInfo } from "../features/operator-policy/index.js";
import { getErrorMessage } from "@getpaseo/protocol/error-utils";

export interface ExternalSocketMetadata {
  transport: "relay" | "hub";
  externalSessionKey?: string;
  relayConnectionId?: string;
  /** Negotiated endpoint security for relay-carried sockets. */
  securityMode?: SecurityMode;
  hubDaemonId?: string;
}

export type SessionAuthMethod =
  | "local_credential"
  | "paired"
  | "password"
  | "unprotected"
  | "header_bearer"
  | "hub"
  | "plugin";

export interface SessionAdmission {
  /** Assigned by peer-checked ingress only; never copied from hello or credentials. */
  attestedRoute?: AttestedViewingRoute;
  principalId: string;
  permissions: readonly DaemonPermission[];
  authMethod?: SessionAuthMethod;
  hubExecutionAgents?: HubExecutionAgents;
  /** True for paired/external sockets. Local IPC and loopback owner traffic stay false. */
  isRemote?: boolean;
  /** App-Only (viewer) admission: desktop viewing is limited to the viewer grant. */
  viewerDesktop?: true;
  /** Limited device (ADR-0426): read on every message, so the owner's changes apply live. */
  deviceToggles?: () => ReadonlySet<DeviceToggle> | null;
  /** A virtual channel has no address of its own; it keeps its physical socket's peer. */
  inheritedPeer?: WebSocketConnectionIdentity["peer"];
}

interface SocketDetachDetails {
  code?: number;
  reason?: unknown;
  error?: Error;
}

interface PendingConnection {
  connectionLogger: pino.Logger;
  helloTimeout: ReturnType<typeof setTimeout> | null;
  identity: WebSocketConnectionIdentity;
  admission: SessionAdmission | null;
  authenticating: boolean;
}

interface WebSocketConnectionIdentity {
  attestedRoute: S2AttestedViewingRoute;
  connectionId: string;
  transport: "direct" | "relay" | "hub";
  peer: "loopback" | "local_ipc" | "external";
  browserOrigin: boolean;
  host?: string;
  origin?: string;
  userAgent?: string;
  remoteAddress?: string;
  relayConnectionId?: string;
  securityMode?: SecurityMode;
  hubDaemonId?: string;
  clientId?: string;
  clientType?: WSHelloMessage["clientType"];
  sessionId?: string;
  appVersion?: string;
}

interface WebSocketServerConfig {
  gitToolsQualification?: import("../features/workspaces/git-tools/index.js").GitToolsQualification;
  gitReplayRuntime?: import("../features/workspaces/git-replay-runtime/index.js").GitReplayRuntimeDependency;
  /** A feature-owned upgrade path dispatched by the composition root. */
  excludedUpgradePath?: string;
  excludedUpgradePaths?: readonly string[];
  allowedOrigins?: Set<string>;
  hostnames?: HostnamesConfig;
  getAllowedOrigins?: () => Set<string>;
  getHostnames?: () => HostnamesConfig | undefined;
  daemonStatusRpc?: boolean;
  relayConfig?: boolean;
  startPaused?: boolean;
  /** Host-owned locked-host state, advertised read-only in server_info.features. */
  lockedHost?: LockedHostService;
  /** Host-owned web-access gate, advertised read-only in server_info.features. */
  webAccess?: WebAccessService;
  /** Host-owned desktop-control permission, advertised read-only in server_info.features. */
  computerUse?: ComputerUseService;
  /** The preview an agent is driving, for `agent.preview_activity.*`. */
  agentPreviewActivity?: import("../features/app-development/agent-preview-tools/index.js").AgentPreviewActivitySources;
  /** ADR-0361: chat reactions, for `agent.reactions.*`. */
  messageReactions?: import("../features/agent-session/message-reactions/index.js").MessageReactionsService;
  hostMemory?: import("../features/agent-tools/host-memory/index.js").HostMemory;
  /** The per-chat artifact record, for `agent.artifacts.*`. */
  chatArtifacts?: import("../features/agent-session/chat-artifacts/index.js").ChatArtifactsService;
  /** Live direct routes disclosed inside authenticated server_info only. */
  authenticatedRoutes?: () => OwnerRoutes;
  /** Counts of corrupt store files moved aside; shown to managing sessions only. */
  storageDiagnostics?: () => { agents: number; schedules: number; managedProcesses: number };
  /** Set when this run replaced an unreadable host database; shown to managing sessions only. */
  recoveredDatabase?: RecoveredDatabaseNotice;
  /** Chats that were working when the host last stopped; shown to managing sessions only. */
  restartRecovery?: RestartRecoveryNotice;
  /** Daemon-scoped peer coordination state; every session shares one runtime. */
  peerRuntime?: PeerRuntime;
  monotonicNow?: () => number;
  suspendGapDetector?: SuspendGapDetector;
  workspaceFileObserver: FileObserver;
  languageServices?: LanguageServices;
  projectConfigStore: ProjectConfigStore;
}

interface InflightRequestTracker {
  session: Session;
  sessionPeak: number;
  daemonPeak: number;
}

function resolveSuspendGapDetector(
  wsConfig: WebSocketServerConfig,
  monotonicNow: () => number,
): SuspendGapDetector {
  if (wsConfig.suspendGapDetector) return wsConfig.suspendGapDetector;
  if (wsConfig.monotonicNow) return new SuspendGapDetector({ now: monotonicNow });
  return sharedSuspendGapDetector;
}

function resolveMonotonicNow(wsConfig: WebSocketServerConfig): () => number {
  return wsConfig.monotonicNow ?? (() => performance.now());
}

/** A session that may manage the daemon or write to workspaces; it sees host-local details. */
/** A notice brings its own title and body. */
function withNoticeText<Notification extends { title: string; body: string }>(
  notification: Notification,
  notice: { title: string; body: string } | undefined,
): Notification {
  return notice ? { ...notification, title: notice.title, body: notice.body } : notification;
}

function isManagingSession(session: Session): boolean {
  const permissions = session.getPermissions();
  return permissions.includes("daemon.manage") || permissions.includes("workspace.write");
}

type WebSocketRuntimeMetrics = SessionRuntimeMetrics & CheckoutDiffMetrics;
interface GitRuntimeMetrics {
  commands: GitCommandRuntimeMetricsSnapshot;
  workspaceService: WorkspaceGitServiceMetrics;
}
type WebSocketRuntimeDiagnosticPayload = WebSocketRuntimeDiagnosticSnapshot<
  WebSocketRuntimeMetrics,
  AgentMetricsSnapshot,
  GitRuntimeMetrics
>;
type WebSocketRuntimeMetricsLogPayload = Omit<WebSocketRuntimeDiagnosticPayload, "collectedAt">;

type TerminalAttentionReason = "finished" | "needs_input";

function resolveTerminalAttentionReason(input: {
  attentionReason?: TerminalActivity["attentionReason"];
  previousState: "working" | "idle" | "attention" | null;
  state: "working" | "idle" | "attention" | null;
}): TerminalAttentionReason | null {
  if (input.attentionReason === "finished") return "finished";
  if (input.attentionReason === "needs_input") return "needs_input";
  if (input.state === "attention") return "needs_input";
  if (input.previousState === "working" && input.state === "idle") return "finished";
  return null;
}

function createFallbackWorkspaceGitSnapshot(cwd: string): WorkspaceGitRuntimeSnapshot {
  return {
    cwd,
    git: {
      isGit: false,
      repoRoot: null,
      mainRepoRoot: null,
      worktreeRelativeCwd: null,
      currentBranch: null,
      remoteUrl: null,
      isPaseoOwnedWorktree: false,
      isDirty: null,
      baseRef: null,
      defaultBaseRef: null,
      baseRefBranch: null,
      aheadBehind: null,
      upstreamRef: null,
      aheadOfOrigin: null,
      behindOfOrigin: null,
      upstreamState: "none",
      hasRemote: false,
      pullRemote: null,
      pushRemote: null,
      firstPushRemote: null,
      diffStat: null,
    },
    forge: {
      featuresEnabled: false,
      authState: "no_remote",
      pullRequest: null,
      error: null,
    },
  };
}

function createFallbackWorkspaceGitService(): WorkspaceGitService {
  return {
    registerWorkspace: () => ({
      unsubscribe: () => {},
    }),
    observeForge: () => ({
      unsubscribe: () => {},
    }),
    onSnapshotUpdated: () => ({
      unsubscribe: () => {},
    }),
    onSnapshotInvalidated: () => ({
      unsubscribe: () => {},
    }),
    getCheckout: async (cwd: string) => ({
      cwd,
      isGit: false,
      currentBranch: null,
      remoteUrl: null,
      worktreeRoot: null,
      isPaseoOwnedWorktree: false,
      mainRepoRoot: null,
    }),
    getGitSnapshot: async (cwd: string) => {
      const { cwd: snapshotCwd, git, forgeWeb } = createFallbackWorkspaceGitSnapshot(cwd);
      return { cwd: snapshotCwd, git, ...(forgeWeb ? { forgeWeb } : {}) };
    },
    getSnapshot: async (cwd: string) => createFallbackWorkspaceGitSnapshot(cwd),
    resolveForge: async () => null,
    getCheckoutDiff: async () => ({ diff: "" }),
    validateBranchRef: async () => ({ kind: "not-found" }),
    hasLocalBranch: async () => false,
    suggestBranchesForCwd: async () => [],
    listStashes: async () => [],
    listWorktrees: async () => [],
    invalidateWorktrees: () => {},
    getProjectSlug: async (cwd: string) => {
      const snapshot = createFallbackWorkspaceGitSnapshot(cwd);
      return deriveProjectSlug(cwd, snapshot.git.isGit ? snapshot.git.remoteUrl : null);
    },
    resolveRepoRoot: async (cwd: string) => cwd,
    resolveRepoRemoteUrl: async () => null,
    refresh: async () => {},
    requestWorkingTreeWatch: async () => ({
      repoRoot: null,
      unsubscribe: () => {},
    }),
    scheduleRefreshForCwd: () => {},
    onWorkspaceStateMayHaveChanged: () => {},
    markUnwatchedStateStale: () => {},
    invalidateForge: () => {},
    getMetrics: () => ({
      workspaceTargetCount: 0,
      workspaceListenerCount: 0,
      forgeListenerCount: 0,
      repositoryTargetCount: 0,
      repositoryWorkspaceLinkCount: 0,
      workingTreeWatchTargetCount: 0,
      workingTreeWatchListenerCount: 0,
      workspaceObservationSetupInFlightCount: 0,
      workingTreeWatchSetupInFlightCount: 0,
      workspaceRefreshInFlightCount: 0,
      workspaceRefreshQueuedCount: 0,
      workspaceRefreshAdmissionActiveCount: 0,
      workspaceRefreshAdmissionPendingCount: 0,
      workspaceObservationSetupAdmissionActiveCount: 0,
      workspaceObservationSetupAdmissionPendingCount: 0,
      fetchInFlightCount: 0,
      snapshotUpdatedListenerCount: 0,
      watcherErrorCallbackCount: 0,
      fileObserver: {
        activeObservationCount: 0,
        nativeHandleCount: 0,
        nativeTrackedFileCount: 0,
        pendingEventCount: 0,
        pendingReconciliationWorkCount: 0,
        pendingClassificationCount: 0,
        reconciliationInFlightCount: 0,
        reconciliationCount: 0,
        scopedReconciliationCount: 0,
        fullReconciliationCount: 0,
        reconciliationFailureCount: 0,
        observerFailureCount: 0,
        directoryLimitFailureCount: 0,
        nativeEventCount: 0,
        nativeChangeEventCount: 0,
        nativeRenameEventCount: 0,
        nativePathlessEventCount: 0,
        nativeClassificationCount: 0,
        nativeShallowScanCount: 0,
        lastReconciliationDurationMs: 0,
        maxReconciliationDurationMs: 0,
      },
    }),
    dispose: async () => {},
  };
}

function createNoopProjectRegistry(): ProjectRegistry {
  return {
    initialize: async () => {},
    existsOnDisk: async () => true,
    list: async () => [],
    get: async () => null,
    getOrCreateActiveByRoot: async (input) => ({
      projectId: "prj_noop",
      rootPath: input.rootPath,
      kind: input.kind,
      displayName: input.displayName,
      projectKey: input.projectKey ?? null,
      customName: null,
      customIconRevision: null,
      createdAt: input.timestamp,
      updatedAt: input.timestamp,
      archivedAt: null,
    }),
    upsert: async () => {},
    update: async () => null,
    archive: async () => {},
    remove: async () => {},
  };
}

function createNoopWorkspaceRegistry(): WorkspaceRegistry {
  return {
    initialize: async () => {},
    existsOnDisk: async () => true,
    listAll: async () => [],
    listActive: async () => [],
    get: async () => null,
    update: async () => null,
    upsert: async () => {},
    archive: async () => false,
    remove: async () => {},
  };
}

function toServerCapabilityState(params: {
  state: SpeechReadinessSnapshot["dictation"];
  reason: string;
}): ServerCapabilityState {
  const { state, reason } = params;
  return {
    enabled: state.enabled,
    reason,
  };
}

function resolveCapabilityReason(params: {
  state: SpeechReadinessSnapshot["dictation"];
  readiness: SpeechReadinessSnapshot;
}): string {
  const { state, readiness } = params;
  if (state.available) {
    return "";
  }

  if (readiness.voiceFeature.reasonCode === "model_download_in_progress") {
    const baseMessage = readiness.voiceFeature.message.trim();
    if (baseMessage.includes("Try again in a few minutes")) {
      return baseMessage;
    }
    return `${baseMessage} Try again in a few minutes.`;
  }

  return state.message;
}

function buildServerCapabilities(params: {
  readiness: SpeechReadinessSnapshot | null;
  managedVoice?: ManagedVoiceCapability;
  managedVoiceDaily?: ManagedVoiceDaily | null;
}): ServerCapabilities | undefined {
  const readiness = params.readiness;
  if (!readiness) {
    return undefined;
  }
  const capabilities: ServerCapabilities = {
    ambleVoice: params.managedVoice ?? managedVoiceUnavailable(),
    // Additive sibling: older clients ignore the key and keep the v1 allowance.
    ...(params.managedVoiceDaily ? { ambleVoiceDaily: params.managedVoiceDaily } : {}),
    voice: {
      dictation: toServerCapabilityState({
        state: readiness.dictation,
        reason: resolveCapabilityReason({
          state: readiness.dictation,
          readiness,
        }),
      }),
      voice: toServerCapabilityState({
        state: readiness.realtimeVoice,
        reason: resolveCapabilityReason({
          state: readiness.realtimeVoice,
          readiness,
        }),
      }),
    },
  };
  if (params.managedVoice && !params.managedVoice.usage?.allowed && capabilities.voice) {
    // A mode the host already reports as unavailable keeps its readable reason (missing or
    // downloading models, disabled); the managed code only names why a ready mode is held back.
    const reason = params.managedVoice.code;
    const { dictation, voice } = capabilities.voice;
    capabilities.voice.dictation =
      dictation.enabled && dictation.reason.trim().length === 0
        ? { enabled: false, reason }
        : dictation;
    capabilities.voice.voice =
      voice.enabled && voice.reason.trim().length === 0 ? { enabled: false, reason } : voice;
  }
  return capabilities;
}

function areServerCapabilitiesEqual(
  current: ServerCapabilities | undefined,
  next: ServerCapabilities | undefined,
): boolean {
  return JSON.stringify(current ?? null) === JSON.stringify(next ?? null);
}

function bufferFromWsData(data: Buffer | ArrayBuffer | Buffer[] | string): Buffer {
  if (typeof data === "string") return Buffer.from(data, "utf8");
  if (Array.isArray(data)) {
    return Buffer.concat(
      data.map((item) => (Buffer.isBuffer(item) ? item : Buffer.from(item as ArrayBuffer))),
    );
  }
  if (Buffer.isBuffer(data)) return data;
  return Buffer.from(data);
}

export interface WebSocketLike {
  maxFrameBytes?: number;
  supportsConcurrentWrites?: boolean;
  readyState: number;
  bufferedAmount?: number;
  send: (
    data: string | Uint8Array | ArrayBuffer,
    callback?: (error?: Error) => void,
  ) => void | Promise<void>;
  close: (code?: number, reason?: string) => void;
  terminate?: () => void;
  on: (event: "message" | "close" | "error", listener: (...args: unknown[]) => void) => void;
  once: (event: "close" | "error", listener: (...args: unknown[]) => void) => void;
}

interface SessionConnectionBase {
  hubExecutionAgents?: HubExecutionAgents;
  permissionCeiling?: readonly DaemonPermission[];
  session: Session;
  principalId: string;
  authMethod: SessionAuthMethod;
  sessionKey: string;
  clientId: string;
  clientType: WSHelloMessage["clientType"];
  clientInfo: NonNullable<WSHelloMessage["clientInfo"]> | null;
  appVersion: string | null;
  clientCapabilities: Record<string, unknown> | null;
  connectedAt: string;
  viaSessionId: string | null;
  servesHostLink: boolean;
  lastIdentity: ConnectedClientIdentity | null;
  connectionLogger: pino.Logger;
  sockets: Set<WebSocketLike>;
}

interface ReconnectableSessionConnection extends SessionConnectionBase {
  lifecycle: "reconnectable";
  externalDisconnectCleanupTimeout: ReturnType<typeof setTimeout> | null;
}

interface PluginSessionConnection extends SessionConnectionBase {
  lifecycle: "ephemeral-plugin";
  pluginId: string;
}

type SessionConnection = ReconnectableSessionConnection | PluginSessionConnection;

interface SocketSessionOptions {
  principalId: string;
  sourceId?: string;
  computerCode?: boolean;
  clientId: string;
  appVersion: string | null;
  clientCapabilities: Record<string, unknown> | null;
  permissions: readonly DaemonPermission[];
  deviceToggles?: () => ReadonlySet<DeviceToggle> | null;
  connectionLogger: pino.Logger;
  onMessage: (message: SessionOutboundMessage) => void;
  onMessageToSource?: (source: object, message: SessionOutboundMessage) => void | Promise<void>;
  onBinaryMessage?: (frame: Uint8Array) => void;
  onBinaryMessageToSource?: (source: object, frame: Uint8Array) => Promise<void>;
  getTransportBufferedAmount?: (source?: object) => number | null;
  onLifecycleIntent?: (intent: SessionLifecycleIntent) => void;
  hubExecutionAgents?: HubExecutionAgents;
  hubRelationships?: HubRelationshipManagement;
  isRemote?: boolean;
  viewerDesktop?: true;
  listConnectedClients?: SessionOptions["listConnectedClients"];
  observeConnectedClients?: SessionOptions["observeConnectedClients"];
  getSessionIdForTunnel?: () => string | undefined;
  getPasswordStatus?: SessionOptions["getPasswordStatus"];
  setDaemonPassword?: SessionOptions["setDaemonPassword"];
}

interface ClosePhysicalSocketParams {
  ws: WebSocketLike;
  logMessage: string;
  logFields?: Record<string, unknown>;
}

const SLOW_REQUEST_THRESHOLD_MS = 500;
const NOTIFIED_UNREAD_FINISH_MAX_ENTRIES = 2048;
const EXTERNAL_SESSION_DISCONNECT_GRACE_MS = 90_000;
const HELLO_TIMEOUT_MS = 15_000;
// Leave time for the rest of daemon cleanup before the worker's shutdown deadline.
const SHUTDOWN_SOCKET_CLOSE_GRACE_MS = 1_000;
const WS_CLOSE_HELLO_TIMEOUT = 4001;
const WS_CLOSE_INVALID_HELLO = 4002;
const WS_CLOSE_INCOMPATIBLE_PROTOCOL = 4003;
const WS_CLOSE_SERVER_SHUTDOWN = 1001;
const WS_PROTOCOL_VERSION = 1;
const WS_RUNTIME_METRICS_FLUSH_MS = 30_000;
const OWNER_SESSION_ADMISSION: SessionAdmission = {
  principalId: "owner",
  permissions: OWNER_PERMISSIONS,
};

/** Sockets whose outbound high-water close has been logged. */
const highWaterLogged = new WeakSet<object>();
/** Type of the message most recently queued on a socket, for high-water diagnostics only. */
const outboundMessageTypes = new WeakMap<object, string>();

/** The socket was closed (or found closed) before this frame could be written. */
class OutboundClosedError extends Error {
  /** True when the high-water close already logged this socket's type and frame size. */
  constructor(readonly alreadyLogged: boolean) {
    super("Source is closed");
    this.name = "OutboundClosedError";
  }
}

export class MissingDaemonVersionError extends Error {
  constructor() {
    super("VoiceAssistantWebSocketServer requires a non-empty daemonVersion.");
    this.name = "MissingDaemonVersionError";
  }
}

export interface HelloRejectionSpec {
  readonly reason: string;
  readonly accepts?: readonly string[];
  readonly message?: string;
}

const KNOWN_HELLO_REJECTED_REASON_SET = new Set<string>(KNOWN_HELLO_REJECTED_REASONS);

export function formatHelloRejectedFrame(
  hello: WSHelloMessage,
  rejection: HelloRejectionSpec,
): WSHelloRejectedMessage | null {
  const accepts = rejection.accepts ? [...rejection.accepts] : [];
  if (hello.capabilities?.[CLIENT_CAPS.evolvableHelloRejection] === true) {
    return {
      type: "hello.rejected",
      reason: rejection.reason,
      accepts,
      ...(rejection.message ? { message: rejection.message } : {}),
    };
  }
  // Older clients discard unknown frames, then use the close code and reason.
  // They never send hello.auth, so avoid sending an unknown envelope to them.
  if (!hello.auth && hello.capabilities?.[CLIENT_CAPS.helloRejection] !== true) {
    return null;
  }
  // COMPAT(evolvableHelloRejection): added in v0.20.0, remove after 2027-06-03 once client floor >= v0.20.0.
  const acceptsPassword = accepts.includes("password");
  let legacyReason: KnownHelloRejectedReason;
  if (KNOWN_HELLO_REJECTED_REASON_SET.has(rejection.reason)) {
    legacyReason = rejection.reason as KnownHelloRejectedReason;
  } else if (acceptsPassword) {
    legacyReason = "password_required";
  } else {
    legacyReason = "incompatible_protocol";
  }
  const legacyAccepts =
    legacyReason !== "incompatible_protocol" && acceptsPassword ? ["password"] : [];
  return {
    type: "hello.rejected",
    reason: legacyReason,
    accepts: legacyAccepts,
  };
}

function closeReasonForHelloRejection(reason: string): string {
  switch (reason) {
    case "password_required":
      return "Password required";
    case "incorrect_password":
      return "Incorrect password";
    case "incompatible_protocol":
      return "Incompatible protocol version";
    default:
      return "Connection refused";
  }
}

interface RequiredWebSocketServices {
  scheduleService: ScheduleService;
  checkoutDiffManager: CheckoutDiffManager;
}

function requireWebSocketServices(params: {
  scheduleService?: ScheduleService;
  checkoutDiffManager?: CheckoutDiffManager;
}): RequiredWebSocketServices {
  const { scheduleService, checkoutDiffManager } = params;
  if (!scheduleService) {
    throw new Error("VoiceAssistantWebSocketServer requires a schedule service.");
  }
  if (!checkoutDiffManager) {
    throw new Error("VoiceAssistantWebSocketServer requires a checkout diff manager.");
  }
  return { scheduleService, checkoutDiffManager };
}

/**
 * WebSocket server that only accepts sockets + parses/forwards messages to the session layer.
 */
function initPushNotifications(
  logger: pino.Logger,
  paseoHome: string,
  pushNotifications?: PushNotifications,
  pushNotificationSender?: PushNotificationSender,
  countAppBadge?: HostAppBadgeCounter,
  coordination?: PushNotificationCoordination,
): { pushNotifications: PushNotifications; pushNotificationSender: PushNotificationSender } {
  const notifications =
    pushNotifications ??
    createPushNotifications({
      logger: logger.child({ module: "push" }),
      filePath: join(paseoHome, "push-tokens.json"),
      webPush: createWebPushSender({ filePath: join(paseoHome, "web-push-keys.json") }),
      countAppBadge,
      ...coordination,
    });
  return {
    pushNotifications: notifications,
    pushNotificationSender: pushNotificationSender ?? notifications,
  };
}

function pluginNotificationFocus(
  open: import("@getpaseo/protocol/messages").PluginNotificationOpenTarget | undefined,
) {
  return open?.type === "agent" && "agentId" in open
    ? { kind: "agent" as const, id: open.agentId }
    : null;
}

export class VoiceAssistantWebSocketServer {
  private readonly logger: pino.Logger;
  private readonly wss: WebSocketServer;
  private readonly hostLinks = new Map<WebSocketLike, DaemonLinkEndpoint>();
  private readonly networkTunnel: NetworkTunnelService;
  private readonly handedOffTunnelSockets = new WeakSet<WebSocketLike>();
  private readonly pendingConnections: Map<WebSocketLike, PendingConnection> = new Map();
  private readonly sessions: Map<WebSocketLike, SessionConnection> = new Map();
  private readonly socketLocalEndpoints = new WeakMap<object, string>();
  private readonly socketViaSessionIds = new WeakMap<WebSocketLike, string>();
  /** What each physical socket was admitted with, so a channel over it cannot get more. */
  private readonly socketAdmissions = new WeakMap<WebSocketLike, SessionAdmission>();
  private readonly socketIdentities: Map<WebSocketLike, WebSocketConnectionIdentity> = new Map();
  private readonly externalSessionsByKey: Map<string, ReconnectableSessionConnection> = new Map();
  private readonly pluginSocketIds = new WeakMap<WebSocketLike, string>();
  private readonly pluginSocketCleanup = new WeakMap<WebSocketLike, () => void>();
  private readonly serverId: string;
  private readonly daemonVersion: string;
  private readonly daemonRuntimeConfig: DaemonRuntimeConfig | undefined;
  private readonly agentManager: AgentManager;
  private readonly agentStorage: AgentStorage;
  public readonly messageReceipts: MessageReceipts;
  private readonly sharedQueue: SharedPendingQueue;
  private readonly sharedQueueStaging: SharedQueueStaging;
  private readonly sharedQueueImageLifetime = new AbortController();
  private readonly videoThumbnails: VideoThumbnailCache;
  readonly agentMessages: AgentMessageDelivery;
  private readonly queueRetry: ReturnType<typeof createQueueRetry>;
  readonly queuedDetails: QueuedMessageDetailsStore;
  readonly queuedTurns: QueuedTurnOptions;
  private readonly preLoadSaves: PreLoadSaves;
  private readonly agentMessageStore: AgentMessageQueueStore;
  /** Synced agent queues. Callers evict an agent's partition when it is archived or deleted. */
  readonly agentQueue: AgentQueueBackend;
  private readonly archiveHeads: ArchiveHeads;
  private readonly workspaceFileObserver: FileObserver;
  private readonly languageServices: LanguageServices | undefined;
  private readonly projectConfigStore: ProjectConfigStore;
  private readonly creationService: CreationService;
  private readonly projectRegistry: ProjectRegistry;
  private readonly projectIconStore: ProjectIconStore;
  private readonly workspaceRegistry: WorkspaceRegistry;
  private readonly workspaceBaseBranch: WorkspaceBaseBranchService;
  private readonly workspaceLabelService: WorkspaceLabelService | null;
  private readonly scheduleService: ScheduleService;
  private botNotifyLevel: ((agentId: string) => Promise<BotNotifyLevel>) | null = null;
  private readonly checkoutDiffManager: CheckoutDiffManager;
  private readonly github: ForgeService;
  private readonly workspaceGitService: WorkspaceGitService;
  private readonly workspaceAutoName: WorkspaceAutoName;
  private readonly downloadTokenStore: DownloadTokenStore;
  private readonly paseoHome: string;
  private ambleRouting: SessionOptions["ambleRouting"];
  private credentialPool: SessionOptions["credentialPool"];
  private harnessExperiments: SessionOptions["harnessExperiments"];
  /** Lent-model limits are removed with the principal's last permission. */
  private modelLending: { removePrincipal(principalId: string): void } | undefined;
  private botPages: SessionOptions["botPages"];
  private botCapabilities: BotsSessionServices | undefined;
  private slackAgent: SessionOptions["slackAgent"];
  private skillProposals: SessionOptions["skillProposals"];
  private channelAgent: SessionOptions["channelAgent"];
  private a2a: SessionOptions["a2a"];
  private externalBots: SessionOptions["externalBots"];
  private workspaceManagement: SessionOptions["workspaceManagement"];
  private speechSettings: SessionOptions["speechSettings"];
  private mcpOauth: SessionOptions["mcpOauth"];
  private connectors: SessionOptions["connectors"];
  private connectedCliAgents: SessionOptions["connectedCliAgents"];
  private ownerAccountTransfer?: OwnerAccountTransferHost;
  private providerInstallation?: HostProviderInstallation;
  private workspaceShare: SessionOptions["workspaceShare"];
  private teamMemberOwner: SessionOptions["teamMemberOwner"];
  private cloudCheckpoints: SessionOptions["cloudCheckpoints"];
  private semanticSearch: SessionOptions["semanticSearch"];
  private agentHistoryCache: SessionOptions["agentHistoryCache"];
  private integrationContext: SessionOptions["integrationContext"];
  private engineeringSourceObservation: SessionOptions["engineeringSourceObservation"];
  private connectedBuild: SessionOptions["connectedBuild"];
  private nativeDevelopment: SessionOptions["nativeDevelopment"];
  private hostWake: HostWake | null = null;
  private pairedDeviceManagement: SessionOptions["pairedDeviceManagement"];
  private revalidatePrincipal: SessionOptions["revalidatePrincipal"];
  private isHostAccountPrincipal: SessionOptions["isHostAccountPrincipal"];
  private readonly lockedHost: LockedHostService | undefined;
  private readonly gitToolsQualification: WebSocketServerConfig["gitToolsQualification"];
  private readonly gitReplayRuntime: WebSocketServerConfig["gitReplayRuntime"];
  private readonly webAccess: WebAccessService | undefined;
  private readonly computerUse: ComputerUseService | undefined;
  private readonly agentPreviewActivity: WebSocketServerConfig["agentPreviewActivity"];
  private readonly messageReactions: WebSocketServerConfig["messageReactions"];
  private readonly hostMemory: WebSocketServerConfig["hostMemory"];
  private readonly chatArtifacts: WebSocketServerConfig["chatArtifacts"];
  private readonly authenticatedRoutes: (() => OwnerRoutes) | undefined;
  private readonly recoveredDatabase: RecoveredDatabaseNotice | undefined;
  private readonly restartRecovery: RestartRecoveryNotice | undefined;
  private readonly storageDiagnostics:
    | (() => { agents: number; schedules: number; managedProcesses: number })
    | undefined;
  private mediaRelay?: import("../features/remote-desktop/remote-media/index.js").MediaRelayService;
  private nativePreview: SessionOptions["nativePreview"];
  private localPublish: SessionOptions["localPublish"];
  private viewerApps: SessionOptions["viewerApps"];
  private previewAccessManagement: SessionOptions["previewAccessManagement"];
  /** COMPAT(previewOverlayDirect): true while an owner-overlay direct preview listener is live. */
  private previewOverlayDirect?: () => boolean;
  private appIdle?: AppIdleRegistry;
  private streamControlPlane: SessionOptions["streamControlPlane"];
  private streamEngineRegistry: SessionOptions["streamEngineRegistry"];
  private wholeDesktop: SessionOptions["wholeDesktop"];
  private previewRtc: SessionOptions["previewRtc"];
  private remoteAccessTime: SessionOptions["remoteAccessTime"];
  private studioLocalPreview?: () => { daemonPublicKeyB64: string; rendered: boolean };
  private getHostTier?: () => string | undefined;
  private getClientPreviewDiagnostics: () => ClientPreviewDiagnosticRecord[] = () => [];
  private readonly managedLocalModels: ExistingOllamaModels;
  private readonly sidebarSync: SidebarSyncService;
  private workspaceEnvironmentsHost?: import("../features/workspaces/workspace-environments/index.js").WorkspaceEnvironmentsHost;
  private readonly connectedHosts: ConnectedHosts;
  private readonly connectedClientsNotifier = createConnectedClientsNotifier();

  toolHosts(permissions: readonly DaemonPermission[]) {
    return createToolHosts(this.connectedHosts, permissions);
  }
  private readonly passwordStore: DaemonPasswordStore;
  private readonly worktreesRoot: string | undefined;
  private readonly daemonConfigStore: DaemonConfigStore;
  private readonly pushNotifications: PushNotifications;
  private readonly pushNotificationSender: PushNotificationSender;
  /** Incoming call push. Absent: phones ring only while the app is open. */
  private readonly voipRing: VoipRingService | undefined;
  // Per agent, the unread finish (by its attention timestamp) that a notification was delivered for.
  private readonly notifiedUnreadFinishAt = new LRUCache<string, number>({
    max: NOTIFIED_UNREAD_FINISH_MAX_ENTRIES,
  });
  private readonly mcpBaseUrl: string | null;
  private speech!: SpeechService | null;
  private terminalManager!: TerminalManager | null;
  private scriptRuntimeStore!: WorkspaceScriptRuntimeStore | null;
  private getDaemonTcpPort!: (() => number | null) | null;
  private getDaemonTcpHost!: (() => string | null) | null;
  private serviceProxy!: ServiceProxySubsystem | null;
  private serviceProxyPublicBaseUrl!: string | null;
  private resolveScriptHealth!:
    | ((workspaceId: string, scriptName: string) => ScriptHealthState | null)
    | null;
  private dictation!: {
    finalTimeoutMs?: number;
  } | null;
  private readonly voiceSpeakHandlers = new Map<string, VoiceSpeakHandler>();
  private readonly voiceCallerContexts = new Map<string, VoiceCallerContext>();
  private readonly workspaceSetupObservation = new WorkspaceSetupObservation();
  private readonly workspaceSetupRuntime: WorkspaceSetupRuntime;
  // One lane per workspace and per checkout across the daemon, so archive, undo, and restore
  // from any client or background caller coordinate through one boundary.
  private readonly workspaceArchiveOperations: WorkspaceArchiveOperations;
  private readonly providerSnapshotManager: ProviderSnapshotManager;
  private onLifecycleIntent!: ((intent: SessionLifecycleIntent) => void) | null;
  private onBranchChanged!:
    | ((workspaceId: string, oldBranch: string | null, newBranch: string | null) => void)
    | null;
  private serverCapabilities: ServerCapabilities | undefined;
  private readonly runtimeMetrics = new WebSocketRuntimeMetricsWindow();
  private readonly monotonicNow: () => number;
  private readonly suspendGapDetector: SuspendGapDetector;
  private daemonInflightRequests = 0;
  private readonly sessionInflightCounts = new WeakMap<Session, number>();
  private readonly activeInflightTrackers = new Set<InflightRequestTracker>();
  private lastRuntimeMetricsSnapshot: WebSocketRuntimeDiagnosticPayload | null = null;
  private runtimeMetricsInterval: ReturnType<typeof setInterval> | null = null;
  private applicationSocketLeaseInterval: ReturnType<typeof setInterval> | null = null;
  private attachmentRetentionInterval: ReturnType<typeof setInterval> | null = null;
  private attachmentRetentionStart: ReturnType<typeof setTimeout> | null = null;
  private attachmentRetentionRunning = false;
  private readonly applicationSocketLease = new ApplicationSocketLease<WebSocketLike>();
  private eventLoopDelayMonitor: ReturnType<typeof monitorEventLoopDelay> | null = null;
  private readonly mainThreadActivity = new MainThreadActivity();
  private mainThreadStallMonitor: MainThreadStallMonitor | null = null;
  private unsubscribeSpeechReadiness: (() => void) | null = null;
  private managedVoice: ManagedVoiceRuntime | undefined;
  private managerHost: SessionOptions["managerHost"];
  private managerPeerHost: SessionOptions["managerPeerHost"];
  private unsubscribeManagedVoice: (() => void) | null = null;
  private unsubscribeDaemonConfigChange: (() => void) | null = null;
  private unsubscribePasswordChange: (() => void) | null = null;
  private unsubscribeTerminalActivity: (() => void) | null = null;
  private unsubscribeWorkspaceMutations: (() => void) | null = null;
  private readonly browserToolsBroker: BrowserToolsBroker | null;
  private readonly workOnThisComputerBroker:
    | import("../features/cross-host/work-on-this-computer/index.js").CrossHostComputerBroker
    | null;
  private readonly hubRelationships: HubRelationshipManagement | null;
  private connectionLifecycle: "starting" | "accepting" | "stopping" = "accepting";
  private readonly advertiseDaemonStatusRpc: boolean;
  private readonly advertiseRelayConfig: boolean;
  private readonly directorySync = new DirectorySyncService();
  private readonly pluginRuntime: SessionOptions["pluginRuntime"];
  private readonly tunnelManager: TunnelManager | null;
  private readonly orchestrationSkills: SessionOptions["orchestrationSkills"];
  private readonly peerRuntime: PeerRuntime | undefined;

  private async validateCompletedCreation(snapshot: CreationSnapshot): Promise<void> {
    if (snapshot.workspace && snapshot.kind === "workspace") {
      const workspace = await this.workspaceRegistry.get(snapshot.workspace.id);
      if (!workspace) throw new Error("Previously created workspace no longer exists");
      const directory = await stat(workspace.cwd).catch(() => null);
      if (!directory?.isDirectory())
        throw Object.assign(new Error(`Directory not found: ${workspace.cwd}`), {
          code: "directory_not_found",
        });
    }
    if (
      snapshot.agentId &&
      !this.agentManager.getAgent(snapshot.agentId) &&
      !(await this.agentStorage.get(snapshot.agentId))
    ) {
      throw new Error("Previously created agent no longer exists");
    }
  }

  constructor(
    server: HTTPServer,
    logger: pino.Logger,
    serverId: string,
    agentManager: AgentManager,
    agentStorage: AgentStorage,
    downloadTokenStore: DownloadTokenStore,
    paseoHome: string,
    daemonConfigStore: DaemonConfigStore,
    mcpBaseUrl: string | null,
    wsConfig: WebSocketServerConfig,
    workspaceAutoName: WorkspaceAutoName,
    private readonly workspaceRuntimeStore: WorkspaceRuntimeStore,
    auth?: DaemonAuthConfig,
    speech?: SpeechService | null,
    terminalManager?: TerminalManager | null,
    dictation?: {
      finalTimeoutMs?: number;
    },
    daemonVersion?: string,
    onLifecycleIntent?: (intent: SessionLifecycleIntent) => void,
    projectRegistry?: ProjectRegistry,
    workspaceRegistry?: WorkspaceRegistry,
    scheduleService?: ScheduleService,
    checkoutDiffManager?: CheckoutDiffManager,
    serviceProxy?: ServiceProxySubsystem | null,
    scriptRuntimeStore?: WorkspaceScriptRuntimeStore | null,
    onBranchChanged?: (
      workspaceId: string,
      oldBranch: string | null,
      newBranch: string | null,
    ) => void,
    getDaemonTcpPort?: () => number | null,
    getDaemonTcpHost?: () => string | null,
    resolveScriptHealth?: (workspaceId: string, scriptName: string) => ScriptHealthState | null,
    workspaceGitService?: WorkspaceGitService,
    github?: ForgeService,
    pushNotificationSender?: PushNotificationSender,
    providerSnapshotManager?: ProviderSnapshotManager,
    daemonRuntimeConfig?: DaemonRuntimeConfig,
    serviceProxyPublicBaseUrl?: string | null,
    browserToolsBroker?: BrowserToolsBroker | null,
    hubRelationships?: HubRelationshipManagement | null,
    workspaceSetupRuntime: WorkspaceSetupRuntime = new WorkspaceSetupRuntime(),
    pluginRuntime?: SessionOptions["pluginRuntime"],
    orchestrationSkills?: SessionOptions["orchestrationSkills"],
    workspaceLabelService?: WorkspaceLabelService,
    workspaceArchiveOperations?: WorkspaceArchiveOperations,
    pushNotifications?: PushNotifications,
    tunnelManager?: TunnelManager | null,
    agentMessageQueueStore?: AgentMessageQueueStore,
    voipRing?: VoipRingService,
    workOnThisComputerBroker?:
      | import("../features/cross-host/work-on-this-computer/index.js").CrossHostComputerBroker
      | null,
    private readonly mcpServer?: PaseoMcpServer,
    private readonly createWorkspaceArchive?: WorkspaceArchiveFactory,
    projectIconStore?: ProjectIconStore,
  ) {
    this.logger = logger.child({ module: "websocket-server" });
    this.workspaceFileObserver = wsConfig.workspaceFileObserver;
    this.languageServices = wsConfig.languageServices;
    this.projectConfigStore = wsConfig.projectConfigStore;
    // Amble: a tunnel never connects back to this daemon's own listener.
    this.networkTunnel = new NetworkTunnelService({
      protectedLoopbackPorts: () => {
        const bound = server.address?.();
        return bound && typeof bound === "object" ? [bound.port] : [];
      },
    });
    this.workspaceSetupRuntime = workspaceSetupRuntime;
    this.workspaceArchiveOperations = resolveWorkspaceArchiveOperations(workspaceArchiveOperations);
    this.advertiseDaemonStatusRpc = wsConfig.daemonStatusRpc !== false;
    this.advertiseRelayConfig = wsConfig.relayConfig !== false;
    this.lockedHost = wsConfig.lockedHost;
    this.gitToolsQualification = freezeGitToolsQualification(wsConfig.gitToolsQualification);
    this.gitReplayRuntime = wsConfig.gitReplayRuntime;
    this.webAccess = wsConfig.webAccess;
    this.computerUse = wsConfig.computerUse;
    this.agentPreviewActivity = wsConfig.agentPreviewActivity;
    this.messageReactions = wsConfig.messageReactions;
    this.hostMemory = wsConfig.hostMemory;
    this.chatArtifacts = wsConfig.chatArtifacts;
    this.authenticatedRoutes = wsConfig.authenticatedRoutes;
    this.storageDiagnostics = wsConfig.storageDiagnostics;
    this.recoveredDatabase = wsConfig.recoveredDatabase;
    this.restartRecovery = wsConfig.restartRecovery;
    this.peerRuntime = wsConfig.peerRuntime;
    this.connectionLifecycle = wsConfig.startPaused === true ? "starting" : "accepting";
    this.monotonicNow = resolveMonotonicNow(wsConfig);
    this.suspendGapDetector = resolveSuspendGapDetector(wsConfig, this.monotonicNow);
    this.serverId = serverId;
    if (typeof daemonVersion !== "string" || daemonVersion.trim().length === 0) {
      throw new MissingDaemonVersionError();
    }
    this.daemonVersion = daemonVersion.trim();
    this.daemonRuntimeConfig = daemonRuntimeConfig;
    this.browserToolsBroker = browserToolsBroker ?? null;
    this.workOnThisComputerBroker = workOnThisComputerBroker ?? null;
    this.hubRelationships = hubRelationships ?? null;
    this.pluginRuntime = pluginRuntime;
    this.tunnelManager = tunnelManager ?? null;
    this.orchestrationSkills = orchestrationSkills;
    this.agentManager = agentManager;
    this.agentStorage = agentStorage;
    const readQueueHistory = async (agentId: string) => {
      // Saved history is read without opening the provider, so it also reads when the
      // provider cannot be opened.
      await loadAgentHistory(agentId, {
        agentManager,
        agentStorage,
        logger: this.logger,
        purpose: "history",
      });
      return agentManager.getTimeline(agentId);
    };
    const queueRetry = createQueueRetry({
      delivery: () => this.agentMessages,
      readHistory: readQueueHistory,
      isBusy: (agentId) =>
        agentManager.hasInFlightRun(agentId) || agentManager.hasPendingPermissions(agentId),
      onError: (err, agentId) => this.logger.warn({ err, agentId }, "Queued message retry failed"),
    });
    agentManager.onStop(queueRetry.stopped);
    this.queueRetry = queueRetry;
    this.queuedDetails = createQueuedMessageDetails(
      join(paseoHome, "queued-message-details.json"),
      (err) => this.logger.warn({ err }, "Failed to keep queued message details"),
    );
    this.preLoadSaves = createPreLoadSaves(join(paseoHome, "pre-load-sends.json"), (err) =>
      this.logger.warn({ err }, "Failed to keep a message while its chat loads"),
    );
    this.agentMessageStore = resolveAgentMessageQueueStore(agentMessageQueueStore);
    this.queuedTurns = createQueuedTurnOptions({
      readSender: async (agentId, messageId) => {
        const kept = await this.queuedDetails.read(agentId, messageId);
        if (!kept) return undefined;
        const { principalId, reasoningSummary, sourceAgentId, taskMode } = kept;
        if (!principalId && !reasoningSummary && !sourceAgentId && !taskMode) return undefined;
        return { principalId, reasoningSummary, sourceAgentId, taskMode };
      },
      authorizeSender: async (sourceAgentId, agentId) => {
        await agentManager.authorizeAgentMessage?.(sourceAgentId, agentId);
      },
      assertSenderAllowed: (agentId, principalId) =>
        assertRemoteTurnAuthority({
          provider: agentManager.getAgent(agentId)?.config.provider,
          definition: (id) =>
            this.providerSnapshotManager.getAgentManagerProviderState().providerDefinitions[id],
          principalId,
          revalidate: this.revalidatePrincipal,
          admittedToManage:
            this.revalidatePrincipal?.(principalId)?.permissions.includes("daemon.manage") === true,
          hubExecution: false,
        }),
    });
    this.agentMessages = createAgentMessageDelivery({
      startGate: createHostAgentStartGate({
        manager: agentManager,
        limit: () => this.daemonConfigStore.get().maxRunningAgents,
      }),
      store: this.agentMessageStore,
      paseoHome,
      recipientStatus: async (agentId) => {
        const record = await agentStorage.get(agentId);
        if (!record) return { status: "deleted" };
        return {
          status: record.archivedAt ? "archived" : "active",
          ...(record.archivedQueueIds?.length
            ? { clearedMessageIds: record.archivedQueueIds }
            : {}),
        };
      },
      verifyModeActor: createQueuedModeActorVerifier({
        agentManager,
        loadCaller: (callerAgentId) =>
          ensureUnarchivedAgentLoaded(callerAgentId, {
            agentManager,
            agentStorage,
            logger: this.logger,
            purpose: "history",
          }),
      }),
      onClearedMessageIdsPurged: (agentId, purgedIds) =>
        agentManager.removeArchivedQueueIds(agentId, purgedIds),
      onRestored: (agentId, records) => queueRetry.resumed(agentId, records),
      readHistory: readQueueHistory,
      onDelivered: async ({ recipientId, id, fingerprint }) => {
        if (fingerprint)
          await this.messageReceipts.complete({
            agentId: recipientId,
            messageId: id,
            fingerprint,
          });
      },
      tryRunOutOfBand: (request, onAccepted) =>
        agentManager.tryRunOutOfBand(
          request.recipientId,
          request.prompt,
          {
            clientMessageId: request.messageIds[0],
            ...(request.uploadedImages.length > 0
              ? { uploadedImages: request.uploadedImages }
              : {}),
            ...(request.uploadedImagesByMessageId.size > 0
              ? { uploadedImagesByMessageId: request.uploadedImagesByMessageId }
              : {}),
          },
          onAccepted,
        ),
      isRunning: (agentId) => agentManager.hasInFlightRun(agentId),
      canSteer: (agentId) => agentManager.canSteer(agentId),
      hasPendingPermission: (agentId) => agentManager.hasPendingPermissions(agentId),
      keepsSteering: createKeepsSteering({
        setting: () => this.daemonConfigStore.get().agentReplyDelivery,
        parentOf: (agentId) =>
          getParentAgentIdFromLabels(agentManager.getAgent(agentId)?.labels) ?? null,
      }),
      onSteerDeferred: ({ recipientId, messageId, reason }) =>
        this.logger.info({ agentId: recipientId, messageId, reason }, "Steer deferred"),
      subscribe: (notify) =>
        agentManager.subscribe(
          (event) => {
            if (event.type === "agent_state") notify(event.agent.id);
          },
          { replayState: false },
        ),
      onStop: (notify) => agentManager.onStop(notify),
      onFollowUpCleared: (agentId) => agentManager.releasePendingTurnClaim(agentId),
      dispatch: async (batch) => {
        // The owner may have spoken since these words were queued, so their author is judged now.
        for (const source of batch.sourceAgentIds ?? [])
          if (await ambleKnownOutside(source))
            outsideSteeringFor(agentManager)?.mark(batch.recipientId);
        const send = {
          agentManager,
          agentStorage,
          agentId: batch.recipientId,
          prompt: batch.prompt,
          ...(batch.uploadedImages.length > 0 ? { uploadedImages: batch.uploadedImages } : {}),
          ...(batch.uploadedImagesByMessageId.size > 0
            ? { uploadedImagesByMessageId: batch.uploadedImagesByMessageId }
            : {}),
          activeTurnBehavior: batch.activeTurnBehavior,
          idleOnly: batch.idleOnly,
          admit: batch.admit,
          sessionMode: batch.sessionMode,
          modeActor: batch.modeActor,
          clearPendingPermissions: batch.clearPendingPermissions,
          unarchive: batch.unarchive,
          logger: this.logger,
        };
        const senderOptions = await this.queuedTurns.forBatch(batch.recipientId, batch.messageIds);
        // A switch starts its own turn, so the senders are checked before the chat moves.
        if (batch.providerSwitch) senderOptions.assertCanRun?.();
        const dispatch = batch.providerSwitch
          ? await runQueuedProviderSwitch({
              ...send,
              providerSwitch: batch.providerSwitch,
              routingEntryBlocked: batch.routingEntryBlocked,
              messageId: batch.messageIds[0]!,
            })
          : await sendPreparedPromptToAgent({
              ...send,
              replaceRunning: batch.replaceRunning,
              sessionMode: batch.sessionMode,
              runOptions: {
                clientMessageId: batch.messageIds[0],
                ...queuedRunOptions(batch.prompt),
                ...(batch.submittedAttachments?.length
                  ? { submittedAttachments: batch.submittedAttachments }
                  : {}),
                ...senderOptions,
                routingEntryBlocked: batch.routingEntryBlocked,
              },
            });
        if (dispatch.disposition === "turn_started")
          await waitForQueuedRunStart(agentManager, batch.recipientId, dispatch.started);
        return dispatch.disposition;
      },
      awaitStart: (agentId, started) =>
        waitForAgentRunStartWithTimeout(agentManager, agentId, started),
      onError: (err, batch) => {
        this.logger.error(
          { err, agentId: batch.recipientId, messageIds: batch.messageIds },
          "Agent message delivery failed",
        );
        queueRetry.failed(batch.recipientId, batch.messageIds, err);
      },
    });
    this.agentMessages.keepSender = async (agentId, messageId, sender, live) => {
      if (Object.keys(sender).length > 0)
        await this.queuedDetails.record(agentId, messageId, sender);
      this.queuedTurns.remember(agentId, messageId, live);
    };
    agentManager.holdInitialPrompt = createInitialPromptHold(this.agentMessages);
    this.agentQueue = createAgentQueueBackend({
      agentMessages: this.agentMessages,
      describe: async (agentId, messageId) => {
        const kept = await this.queuedDetails.read(agentId, messageId);
        if (!kept) return undefined;
        const { deviceName, editedBy, editedAt } = kept;
        return {
          ...(deviceName ? { deviceName } : {}),
          ...(editedBy ? { editedBy, editedAt } : {}),
        };
      },
      onError: (err, { agentId }) =>
        this.logger.error({ err, agentId }, "Failed to emit agent queue update"),
    });
    agentManager.setQueuedFollowUpHook({
      hasReadyFollowUp: (agentId) => this.agentMessages.hasReadyFollowUp(agentId),
      onForegroundTurnFinalized: (agentId) => this.agentMessages.notifyTurnEnded(agentId),
    });
    this.messageReceipts = new MessageReceipts(join(paseoHome, "agent-requests"));
    this.videoThumbnails = new VideoThumbnailCache(join(paseoHome, "cache", "video-thumbnails"));
    this.sharedQueueStaging = new SharedQueueStaging({
      rootDirectory: join(paseoHome, "shared-queue-staging"),
      onError: (error) => this.logger.warn({ err: error }, "Shared queue staging cleanup failed"),
    });
    this.sharedQueue = new SharedPendingQueue(
      Date.now,
      async (entry, notificationSource, payload) => {
        const agent = this.agentManager.getAgent(entry.agentId);
        if (!agent || agent.lifecycle !== "idle") return false;
        const messageId = sharedQueueMessageId(entry);
        const queueAdmission = await prepareSharedQueueManagerPrompt({
          agentId: entry.agentId,
          messageId,
          taskMode: entry.taskMode,
          managerHost: this.managerHost,
          agentManager: this.agentManager,
          agentStorage: this.agentStorage,
          notificationSource,
        });
        if (queueAdmission === false) return false;
        const images = payload?.images ?? [];
        const prompt =
          payload && (images.length > 0 || payload.attachments.length > 0)
            ? buildAgentPrompt(
                entry.text,
                images,
                payload.attachments as Parameters<typeof buildAgentPrompt>[2],
              )
            : entry.text;
        await sendPromptToAgent({
          agentMessages: this.agentMessages,
          agentManager: this.agentManager,
          agentStorage: this.agentStorage,
          agentId: entry.agentId,
          prompt,
          messageId,
          taskMode: entry.taskMode,
          activeTurnBehavior: "interrupt",
          clearPendingPermissions: true,
          runOptions: {
            notificationSource,
            ...queueAdmission,
            ...(images.length > 0
              ? {
                  imageValidationSignal: this.sharedQueueImageLifetime.signal,
                  imageInputOwnershipSignal: this.sharedQueueImageLifetime.signal,
                }
              : {}),
          },
          logger: this.logger,
        });
        return true;
      },
      this.sharedQueueStaging,
      new SharedQueuePersistence(
        join(paseoHome, "shared-queue", "queue.json"),
        (error, preservedPath) =>
          this.logger.warn(
            { err: error, preservedPath },
            "Shared queue state was preserved for recovery",
          ),
      ),
      createSubmittedCheck(async (agentId) => {
        await loadAgentHistory(agentId, {
          agentManager,
          agentStorage,
          logger: this.logger,
          purpose: "history",
        });
        return agentManager.getTimeline(agentId);
      }),
    );
    void this.sharedQueueStaging
      .initialize(this.sharedQueue.stagedPayloadKeys())
      .then(() => this.sharedQueue.reconcileStaging())
      .catch((error) =>
        this.logger.warn({ err: error }, "Shared queue staging could not be initialized"),
      );
    this.creationService = new CreationService(
      join(paseoHome, "creations"),
      this.logger.child({ module: "creation" }),
      (snapshot) => this.validateCompletedCreation(snapshot),
      join(paseoHome, "agent-requests"),
    );
    this.projectRegistry = projectRegistry ?? createNoopProjectRegistry();
    this.workspaceRegistry = workspaceRegistry ?? createNoopWorkspaceRegistry();
    this.unsubscribeWorkspaceMutations = this.forgetSetupOfInactiveWorkspaces();
    this.archiveHeads = createArchiveHeads({
      workspaceRegistry: this.workspaceRegistry,
      projectRegistry: this.projectRegistry,
      agentStorage: this.agentStorage,
      onError: (err, resource) =>
        this.logger.error({ err, resource }, "Failed to emit archive head update"),
    });
    this.workspaceLabelService = workspaceLabelService ?? null;
    const requiredServices = requireWebSocketServices({
      scheduleService,
      checkoutDiffManager,
    });
    this.scheduleService = requiredServices.scheduleService;
    this.checkoutDiffManager = requiredServices.checkoutDiffManager;
    this.github = github ?? createGitHubService();
    this.workspaceGitService = workspaceGitService ?? createFallbackWorkspaceGitService();
    this.worktreesRoot = daemonRuntimeConfig?.worktreesRoot;
    this.projectIconStore = resolveProjectIconStore({
      store: projectIconStore,
      paseoHome,
      worktreesRoot: this.worktreesRoot,
    });
    this.workspaceBaseBranch = createWorkspaceBaseBranchService({
      paseoHome,
      worktreesRoot: this.worktreesRoot,
      workspaceRegistry: this.workspaceRegistry,
      workspaceGitService: this.workspaceGitService,
    });
    this.workspaceAutoName = workspaceAutoName;
    this.downloadTokenStore = downloadTokenStore;
    this.paseoHome = paseoHome;
    this.managedLocalModels = new ExistingOllamaModels({});
    this.sidebarSync = new SidebarSyncService(
      createSidebarSyncFileStorage(join(paseoHome, "sidebar-preferences.json")),
    );
    void initializeWorkspaceEnvironmentsHost(
      {
        hostHome: paseoHome,
        projects: this.projectRegistry,
        workspaces: this.workspaceRegistry,
      },
      () => logger.warn("Workspace environments are unavailable"),
    ).then((host) => (this.workspaceEnvironmentsHost = host));
    this.connectedHosts = new ConnectedHosts({
      home: paseoHome,
      self: { serverId, label: getHostName(), version: this.daemonVersion },
      logger: logger.child({ module: "connected-hosts" }),
    });
    this.passwordStore = resolveDaemonPasswordStore(auth, (hash) =>
      daemonConfigStore.persistAuthPasswordHash(hash),
    );
    this.daemonConfigStore = daemonConfigStore;
    this.unsubscribePasswordChange = this.bindPasswordReloadListener();
    this.mcpBaseUrl = mcpBaseUrl;
    this.assignOptionalServices({
      speech,
      terminalManager,
      dictation,
      onLifecycleIntent,
      serviceProxy,
      scriptRuntimeStore,
      onBranchChanged,
      getDaemonTcpPort,
      getDaemonTcpHost,
      serviceProxyPublicBaseUrl,
      resolveScriptHealth,
    });
    if (!providerSnapshotManager) {
      throw new Error("providerSnapshotManager is required");
    }
    this.providerSnapshotManager = providerSnapshotManager;
    this.serverCapabilities = buildServerCapabilities({
      readiness: this.speech?.getReadiness() ?? null,
    });
    this.unsubscribeSpeechReadiness =
      this.speech?.onReadinessChange((snapshot) => {
        this.publishSpeechReadiness(snapshot);
      }) ?? null;
    const unsubscribeProviderConfig = attachMutableProviderConfigOwner({
      store: this.daemonConfigStore,
      providerSnapshotManager: this.providerSnapshotManager,
      updateProviderRegistry: (state) => this.agentManager.updateProviderRegistry(state),
    });
    const unsubscribeChange = this.daemonConfigStore.onChange((config) => {
      this.broadcastDaemonConfigChanged(config);
    });
    this.unsubscribeDaemonConfigChange = () => {
      unsubscribeProviderConfig();
      unsubscribeChange();
    };

    const push = initPushNotifications(
      this.logger,
      paseoHome,
      pushNotifications,
      pushNotificationSender,
      createHostAppBadgeCounter(
        hostAppBadgeSources({
          serverId,
          agentManager,
          agentStorage,
          workspaces: this.workspaceRegistry,
          projects: this.projectRegistry,
          providers: this.providerSnapshotManager,
        }),
      ),
      {
        isActiveDeviceFirstEnabled: () => this.isActiveDeviceFirstEnabled(),
        listActiveDevices: (nowMs) => this.listActivePushDeviceKeys(nowMs),
        isChatStillUnread: ({ payload }) => this.isPushChatStillUnread(payload),
      },
    );
    this.pushNotifications = push.pushNotifications;
    this.pushNotificationSender = push.pushNotificationSender;
    this.voipRing = voipRing;

    this.agentManager.setAgentAttentionCallback((params) => {
      void this.broadcastAgentAttention(params).catch((err) => {
        this.logger.warn({ err, agentId: params.agentId }, "Failed to broadcast agent attention");
      });
    });

    this.wss = this.createWebSocketServer(server, wsConfig, auth);
    this.startRuntimeMetricsInterval();
    this.startApplicationSocketLeaseInterval();
    this.startAttachmentRetention();

    this.logger.info("WebSocket server initialized on /ws");
  }

  private assignOptionalServices(params: {
    speech: SpeechService | null | undefined;
    terminalManager: TerminalManager | null | undefined;
    dictation: { finalTimeoutMs?: number } | undefined;
    onLifecycleIntent: ((intent: SessionLifecycleIntent) => void) | undefined;
    serviceProxy: ServiceProxySubsystem | null | undefined;
    scriptRuntimeStore: WorkspaceScriptRuntimeStore | null | undefined;
    onBranchChanged:
      | ((workspaceId: string, oldBranch: string | null, newBranch: string | null) => void)
      | undefined;
    getDaemonTcpPort: (() => number | null) | undefined;
    getDaemonTcpHost: (() => string | null) | undefined;
    serviceProxyPublicBaseUrl: string | null | undefined;
    resolveScriptHealth:
      | ((workspaceId: string, scriptName: string) => ScriptHealthState | null)
      | undefined;
  }): void {
    this.speech = params.speech ?? null;
    this.terminalManager = params.terminalManager ?? null;
    if (this.terminalManager) {
      this.unsubscribeTerminalActivity = this.terminalManager.subscribeTerminalActivity((event) => {
        const reason = resolveTerminalAttentionReason({
          attentionReason: event.activity?.attentionReason,
          previousState: event.previous?.state ?? null,
          state: event.activity?.state ?? null,
        });
        if (!reason) {
          return;
        }
        void this.broadcastTerminalAttention({
          terminalId: event.terminalId,
          cwd: event.cwd,
          ...(event.workspaceId ? { workspaceId: event.workspaceId } : {}),
          terminalName: event.name,
          reason,
        }).catch((err) => {
          this.logger.warn(
            { err, terminalId: event.terminalId },
            "Failed to broadcast terminal attention",
          );
        });
      });
    }
    this.dictation = params.dictation ?? null;
    this.onLifecycleIntent = params.onLifecycleIntent ?? null;
    this.serviceProxy = params.serviceProxy ?? null;
    this.serviceProxyPublicBaseUrl = params.serviceProxyPublicBaseUrl ?? null;
    this.scriptRuntimeStore = params.scriptRuntimeStore ?? null;
    this.onBranchChanged = params.onBranchChanged ?? null;
    this.getDaemonTcpPort = params.getDaemonTcpPort ?? null;
    this.getDaemonTcpHost = params.getDaemonTcpHost ?? null;
    this.resolveScriptHealth = params.resolveScriptHealth ?? null;
  }

  private createWebSocketServer(
    server: HTTPServer,
    wsConfig: WebSocketServerConfig,
    _auth: DaemonAuthConfig | undefined,
  ): WebSocketServer {
    // Feature-owned upgrade paths (local preview, direct listeners) and the service proxy's hosts
    // must not be answered by the server-attached `/ws` handler too, so upgrades dispatch here.
    const dispatchesUpgrades =
      wsConfig.excludedUpgradePath !== undefined ||
      wsConfig.excludedUpgradePaths !== undefined ||
      this.serviceProxy !== null;
    const wss = new WebSocketServer({
      ...(dispatchesUpgrades ? { noServer: true } : { server }),
      path: "/ws",
      maxPayload: MAX_WEBSOCKET_MESSAGE_BYTES,
      handleProtocols: (protocols) =>
        selectWebSocketProtocol(protocols, this.passwordStore.getPasswordHash()),
      verifyClient: ({ req }, callback) => {
        this.verifyWsUpgrade(
          req,
          wsConfig.getAllowedOrigins?.() ?? wsConfig.allowedOrigins ?? new Set(),
          wsConfig.getHostnames?.() ?? wsConfig.hostnames,
          callback,
        );
      },
    });
    if (dispatchesUpgrades) {
      const upgrade = (
        req: IncomingMessage,
        socket: import("node:stream").Duplex,
        head: Buffer,
      ) => {
        if (
          req.url !== undefined &&
          (req.url === wsConfig.excludedUpgradePath ||
            wsConfig.excludedUpgradePaths?.includes(req.url))
        )
          return;
        // The service proxy owns registered routes and denies misses in its namespace.
        if (this.serviceProxy?.ownsUpgradeHost(req.headers.host)) return;
        wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
      };
      server.on("upgrade", upgrade);
      wss.once("close", () => server.off("upgrade", upgrade));
    }
    wss.on("connection", (ws, request) => {
      const socket = Object.assign(ws, { maxFrameBytes: DIRECT_WEBSOCKET_FRAME_BYTES });
      void this.attachAuthenticatedSocket(socket, request);
    });
    return wss;
  }

  private startRuntimeMetricsInterval(): void {
    this.suspendGapDetector.start();
    this.eventLoopDelayMonitor = monitorEventLoopDelay({ resolution: 10 });
    this.eventLoopDelayMonitor.enable();
    this.mainThreadStallMonitor = startMainThreadStallMonitor({
      logger: this.logger,
      activity: this.mainThreadActivity,
    });
    const runtimeMetricsInterval = setInterval(() => {
      this.flushRuntimeMetrics();
    }, WS_RUNTIME_METRICS_FLUSH_MS);
    this.runtimeMetricsInterval = runtimeMetricsInterval;
    (runtimeMetricsInterval as unknown as { unref?: () => void }).unref?.();
  }

  private startAttachmentRetention(): void {
    const sweep = () => {
      if (this.attachmentRetentionRunning) return;
      this.attachmentRetentionRunning = true;
      void this.agentManager
        .pruneArchivedAttachments()
        .then((removed) => {
          if (removed > 0) this.logger.info({ removed }, "Archived chat attachments were pruned");
          return undefined;
        })
        .catch((error) => {
          this.logger.warn({ err: error }, "Archived chat attachment cleanup will retry");
        })
        .finally(() => {
          this.attachmentRetentionRunning = false;
        });
    };
    this.attachmentRetentionStart = setTimeout(sweep, 5 * 60 * 1000);
    this.attachmentRetentionInterval = setInterval(sweep, 60 * 60 * 1000);
    this.attachmentRetentionStart.unref?.();
    this.attachmentRetentionInterval.unref?.();
  }

  private startApplicationSocketLeaseInterval(): void {
    const interval = setInterval(() => {
      for (const ws of this.applicationSocketLease.listExpired()) {
        this.closePhysicalSocket({
          ws,
          logMessage: "Closing physical WebSocket with expired application lease",
        });
      }
    }, APPLICATION_SOCKET_LEASE_CHECK_INTERVAL_MS);
    this.applicationSocketLeaseInterval = interval;
    (interval as unknown as { unref?: () => void }).unref?.();
  }

  // Main-loop stall visibility: terminal frames and agent traffic share one event
  // loop, so delay percentiles here are the ground truth for "the daemon is busy".
  private snapshotEventLoopDelay(): { p50Ms: number; p99Ms: number; maxMs: number } | null {
    const monitor = this.eventLoopDelayMonitor;
    if (!monitor) {
      return null;
    }
    const toMs = (nanoseconds: number): number => Math.round(nanoseconds / 1e5) / 10;
    const snapshot = {
      p50Ms: toMs(monitor.percentile(50)),
      p99Ms: toMs(monitor.percentile(99)),
      maxMs: toMs(monitor.max),
    };
    monitor.reset();
    return snapshot;
  }

  private verifyWsUpgrade(
    req: IncomingMessage,
    allowedOrigins: Set<string>,
    hostnames: HostnamesConfig | undefined,
    callback: (res: boolean, code?: number, message?: string) => void,
  ): void {
    if (this.connectionLifecycle !== "accepting") {
      callback(false, 503, "Server not ready");
      return;
    }

    const requestMetadata = extractSocketRequestMetadata(req);
    const origin = requestMetadata.origin;
    const requestHost = requestMetadata.host ?? null;
    if (requestHost && !isHostnameAllowed(requestHost, hostnames)) {
      this.incrementRuntimeCounter("hostRejected");
      this.logger.warn(
        { ...requestMetadata, host: requestHost },
        "Rejected connection from disallowed host",
      );
      callback(false, 403, "Host not allowed");
      return;
    }
    if (!origin || isDaemonOriginAllowed(origin, requestHost, allowedOrigins)) {
      callback(true);
    } else {
      this.incrementRuntimeCounter("originRejected");
      this.logger.warn({ ...requestMetadata, origin }, "Rejected connection from origin");
      callback(false, 403, "Origin not allowed");
    }
  }

  private async attachAuthenticatedSocket(ws: WebSocket, request: IncomingMessage): Promise<void> {
    const ownerPipe = isOwnerSocket(request.socket);
    if (
      !ownerPipe &&
      refusesDirectSocket({
        remoteAddress: request.socket.remoteAddress,
        passwordConfigured: Boolean(this.passwordStore.getPasswordHash()),
        hasBearerProtocol: Boolean(
          extractWsBearerToken(extractWsBearerProtocol(request.headers["sec-websocket-protocol"])),
        ),
      })
    ) {
      ws.close(4003, "OWNER_REPAIR_REQUIRED");
      return;
    }
    // Header validation is asynchronous. Buffer frames until the socket has a
    // pending hello handler so an eager client cannot lose its first message.
    ws.pause();
    try {
      // COMPAT(headerAuth): added in v0.9.1, remove after 2027-03-24.
      const protocol = extractWsBearerProtocol(request.headers["sec-websocket-protocol"]);
      const token =
        extractHttpBearerToken(request.headers.authorization) ?? extractWsBearerToken(protocol);
      const hasHeaderCredential = token !== null;
      const password = this.passwordStore.getPasswordHash();
      const versionBefore = this.passwordStore.getVersion();
      let preAdmitted: SessionAdmission | null = null;
      if (ownerPipe) {
        preAdmitted = { ...OWNER_SESSION_ADMISSION, authMethod: "local_credential" };
      } else if (password && hasHeaderCredential) {
        const requestMetadata = extractSocketRequestMetadata(request);
        const verification = await this.passwordStore.verify(token, {
          sourceKey: passwordSourceKeyForIp(requestMetadata.remoteAddress, "direct"),
        });
        if (!verification.ok) {
          if (verification.throttled) {
            this.logger.warn(
              { ...requestMetadata, hasToken: true },
              "Throttled WebSocket connection due to password verification load",
            );
            ws.close(WS_CLOSE_TRY_AGAIN_LATER, "Too many password attempts");
            return;
          }
          const reason = "Incorrect password";
          this.logger.warn(
            { ...requestMetadata, hasToken: true },
            "Rejected WebSocket connection with invalid daemon password",
          );
          ws.close(WS_CLOSE_DAEMON_AUTH_FAILED, reason);
          return;
        }
        // Amble: a removal during the check ends this sign-in too.
        if (this.passwordStore.getVersion() !== versionBefore) {
          this.logger.warn(
            { ...requestMetadata, hasToken: true },
            "Rejected WebSocket connection after daemon password rotated during authentication",
          );
          ws.close(WS_CLOSE_DAEMON_AUTH_FAILED, "Incorrect password");
          return;
        }
        preAdmitted = {
          ...OWNER_SESSION_ADMISSION,
          authMethod: "header_bearer",
        };
      }

      await this.attachSocket(ws, request, undefined, false, preAdmitted);
    } finally {
      ws.resume();
    }
  }

  private cloudComputerId: string | null = null;
  /** Marks this daemon as a Amble Cloud VM so server_info can report its location. */
  /** Queues, held, what a stopped daemon was still loading. Call before the queues are restored. */
  public async restorePreLoadSends(): Promise<void> {
    await this.preLoadSaves.restore(this.agentMessageStore, this.queuedDetails);
  }

  public setCloudComputerId(id: string | null): void {
    this.cloudComputerId = id;
  }

  private cloudRuntimeAdmission: SessionOptions["cloudRuntimeAdmission"];
  public setCloudRuntimeAdmission(gate: SessionOptions["cloudRuntimeAdmission"]): void {
    this.cloudRuntimeAdmission = gate;
    for (const session of this.listSessions()) session.setCloudRuntimeAdmission(gate);
  }

  public setOwnerAccountTransfer(service: OwnerAccountTransferHost): void {
    this.ownerAccountTransfer = service;
  }

  /** Bootstrap wires the wake online-sync owner before the server listens. */
  public setHostWake(service: HostWake): void {
    this.hostWake = service;
  }

  /** Daemon-scoped peer state; the tool catalog reads it through the host dependencies. */
  public getPeerRuntime(): PeerRuntime | undefined {
    return this.peerRuntime;
  }

  public setPairedDeviceManagement(
    service: NonNullable<SessionOptions["pairedDeviceManagement"]>,
  ): void {
    this.pairedDeviceManagement = service;
  }

  /** Live lookup of a paired principal's current record (sessions re-check it per request). */
  public setRevalidatePrincipal(lookup: NonNullable<SessionOptions["revalidatePrincipal"]>): void {
    this.revalidatePrincipal = lookup;
  }

  public setHostAccountPrincipalCheck(
    check: NonNullable<SessionOptions["isHostAccountPrincipal"]>,
  ): void {
    this.isHostAccountPrincipal = check;
  }

  public setNativePreview(service: NonNullable<SessionOptions["nativePreview"]>): void {
    this.nativePreview = service;
  }
  public setLocalPublish(service: NonNullable<SessionOptions["localPublish"]>): void {
    this.localPublish = service;
  }
  public setViewerApps(service: NonNullable<SessionOptions["viewerApps"]>): void {
    this.viewerApps = service;
  }
  public setPreviewAccessManagement(
    service: NonNullable<SessionOptions["previewAccessManagement"]>,
  ): void {
    this.previewAccessManagement = service;
  }
  public setPreviewOverlayDirect(available: () => boolean): void {
    this.previewOverlayDirect = available;
  }
  public setAppIdle(service: AppIdleRegistry): void {
    this.appIdle = service;
  }
  /** Remote-desktop and app-stream owners, injected before the first admission. */
  public setStreamRelay(services: {
    streamControlPlane: NonNullable<SessionOptions["streamControlPlane"]>;
    streamEngineRegistry: NonNullable<SessionOptions["streamEngineRegistry"]>;
    wholeDesktop: NonNullable<SessionOptions["wholeDesktop"]>;
    remoteAccessTime?: SessionOptions["remoteAccessTime"];
    getHostTier?: () => string | undefined;
  }): void {
    this.streamControlPlane = services.streamControlPlane;
    this.streamEngineRegistry = services.streamEngineRegistry;
    this.wholeDesktop = services.wholeDesktop;
    this.remoteAccessTime = services.remoteAccessTime;
    this.getHostTier = services.getHostTier;
  }
  public setPreviewRtc(service: NonNullable<SessionOptions["previewRtc"]>): void {
    this.previewRtc = service;
  }
  public setStudioLocalPreview(
    service: () => { daemonPublicKeyB64: string; rendered: boolean },
  ): void {
    this.studioLocalPreview = service;
  }
  public setClientPreviewDiagnostics(source: () => ClientPreviewDiagnosticRecord[]): void {
    this.getClientPreviewDiagnostics = source;
  }

  private viewingRouteForSocket(source: object): S2AttestedViewingRoute {
    return this.socketIdentities.get(source as WebSocketLike)?.attestedRoute ?? "unknown";
  }

  public async resolveAgentWorkflowAccess(
    agentId: string,
    options?: { retainPlacement?: boolean },
  ): Promise<AgentWorkflowAccess | null> {
    for (const connection of this.sessions.values()) {
      const access = await connection.session.resolveAgentWorkflowAccess(agentId, options);
      if (access) return access;
    }
    return null;
  }

  private localPublishFeatures(): {
    localPublish?: true;
    viewerAppSelection?: true;
    viewerAppBuildVersions?: true;
  } {
    return this.localPublish
      ? {
          localPublish: true,
          ...(this.viewerApps
            ? { viewerAppSelection: true as const, viewerAppBuildVersions: true as const }
            : {}),
        }
      : {};
  }

  private previewFeatures(): NonNullable<ServerInfoStatusPayload["features"]> {
    const rtc = this.previewRtc;
    const renderedVideo =
      rtc?.rendered &&
      rtc.sessions.hasEngine() &&
      (rtc.available() || (rtc.relayAllowed?.() && rtc.relayConfigured?.()));
    return {
      ...(rtc?.authenticationAvailable?.() ? { previewAuthentication: true } : {}),
      ...(rtc?.sessions.hasEngine() && rtc.available() ? { previewRtcLan: true } : {}),
      ...(rtc?.sessions.hasEngine() && rtc.relayAllowed?.() && rtc.relayConfigured?.()
        ? { previewRtcRelay: true }
        : {}),
      ...(rtc?.rendered
        ? {
            previewRendered: true,
            previewRenderedNavigation: true,
            previewRenderedPersistentFrames: true,
            previewRenderedIde: true,
          }
        : {}),
      ...(renderedVideo ? { previewRenderedVideo: true } : {}),
    };
  }

  private previewAccessFeatures(
    session: Session,
  ): NonNullable<ServerInfoStatusPayload["features"]> {
    return {
      ...(this.previewAccessManagement &&
      (session.allowsPermission("access.manage") || session.allowsPermission("app.share"))
        ? { previewAccessManagement: true, sharedContent: true }
        : {}),
      // COMPAT(previewOverlayDirect): host capability, not caller authority. A capable client
      // asks for the overlay direct endpoint; older clients ignore it and stay relay-only.
      ...(this.previewOverlayDirect?.() ? { previewOverlayDirect: true } : {}),
    };
  }

  private nativeWatchFeatures() {
    return {
      ...(this.nativePreview?.supportsWatchos === true ? { nativeWatchPreview: true } : {}),
      ...(this.nativePreview?.supportsWearos === true ? { nativeWearPreview: true } : {}),
    };
  }

  /**
   * COMPAT(hostAddons): optional host add-ons this host has mounted and enabled.
   * A legacy bundled host omits it and clients keep their built-in surfaces. This
   * reports service presence, not the caller's authority.
   */
  private hostAddonsFeature(): { hostAddons: HostAddonId[] } {
    const addons: HostAddonId[] = [];
    if (this.botCapabilities?.bots) addons.push(HOST_ADDONS.bots);
    const nativeDesktop =
      this.streamControlPlane !== undefined &&
      this.streamControlPlane !== null &&
      (this.streamEngineRegistry?.hasEngine() ?? true);
    if (nativeDesktop || this.wholeDesktop) addons.push(HOST_ADDONS.remoteDesktop);
    return { hostAddons: addons };
  }

  /**
   * COMPAT(streamRemoteApp): advertised only while a remote-desktop engine is
   * mounted. Absent on hosts without one; `stream.*` RPCs then fail closed
   * with STREAM_UNAVAILABLE.
   */
  private streamRemoteAppFeature(): {
    streamRemoteApp?: true;
    streamWholeDesktop?: true;
    streamAppDocumentLaunch?: true;
    projectToolDiscovery?: true;
  } {
    const available =
      this.streamControlPlane !== undefined &&
      this.streamControlPlane !== null &&
      (this.streamEngineRegistry?.hasEngine() ?? true);
    return {
      ...(available ? { streamRemoteApp: true as const } : {}),
      ...(available && this.streamControlPlane?.supportsDocumentLaunch()
        ? { streamAppDocumentLaunch: true as const }
        : {}),
      ...(available &&
      this.streamControlPlane?.supportsDocumentLaunch() &&
      supportsHostApps() &&
      supportsProjectToolRegistration()
        ? { projectToolDiscovery: true as const }
        : {}),
      ...(this.wholeDesktop ? { streamWholeDesktop: true as const } : {}),
    };
  }

  /**
   * Git tools capabilities. Basic tools need workspace write and an owned Git process; the
   * expansions (settings, publication, protection, deletion, cleanup, replay runtime, worktree
   * archive management) also need the host's release qualification and the session's live
   * authority.
   */
  private gitToolsFeatures(session: Session): NonNullable<ServerInfoStatusPayload["features"]> {
    const permitted = session.allowsPermission("workspace.write");
    const available = permitted && gitToolsExecutionAvailable();
    return {
      gitTools: available,
      gitToolsLineSelection: available,
      gitToolsDiscard: available,
      gitToolsHistory: available,
      gitToolsBlame: available,
      gitToolsCompare: available,
      gitToolsCommitDetails: available,
      gitToolsStashDetails: available,
      gitToolsStashRecoveryCandidates: available,
      gitToolsStashRecovery: available,
      gitToolsRefsDetails: available,
      gitToolsReflogDetails: available,
      gitToolsBranchTracking: available,
      gitToolsWorktreesDetails: available,
      gitToolsWorktreeArchiveManagement:
        available &&
        this.gitToolsQualification?.worktreeArchiveManagement === true &&
        session.gitToolsWorktreeArchiveManagementAvailable?.() === true,
      gitToolsWorktreeLocks: available,
      gitToolsSubmodulesDetails: available,
      gitToolsSubmoduleCheckout: available,
      gitToolsLfsDetails: available,
      gitToolsRepositorySettings: this.gitToolsSettingsFeature(session, available),
      gitToolsRepositorySettingsWrite: this.gitToolsSettingsFeature(session, available),
      gitToolsRemotePublication: gitToolsReleaseAllows("remotePublicationPreview") && available,
      gitToolsTagPublication:
        gitToolsReleaseAllows("tagPublish", this.gitToolsQualification) && available,
      gitToolsProjectGitPolicy: this.gitToolsProjectPolicyFeature(session, available),
      gitToolsMaintenance: available,
      gitToolsRemoteProtection:
        gitToolsReleaseAllows("remoteProtectionPreview", this.gitToolsQualification) &&
        available &&
        session.gitToolsRemoteProtectionAvailable?.() === true,
      gitToolsRemoteBranchDeletion:
        gitToolsReleaseAllows("remoteBranchDeletionPreview", this.gitToolsQualification) &&
        available &&
        session.gitToolsRemoteBranchDeletionAvailable?.() === true,
      gitToolsRemoteBranchCleanup:
        gitToolsReleaseAllows("remoteBranchCleanupPreview", this.gitToolsQualification) &&
        available &&
        session.gitToolsRemoteBranchCleanupAvailable?.() === true,
      ...this.gitToolsRemoteTagFeatures(session, available),
      gitToolsReplayPlans: available,
      gitToolsConflictVersions: available,
      // Implementation capability never substitutes for repository/path admission.
      gitToolsReplayRuntime:
        gitToolsReleaseAllows("replayStart") &&
        permitted &&
        session.gitToolsReplayRuntimeAvailable?.() === true,
    };
  }

  private gitToolsSettingsFeature(session: Session, available: boolean) {
    return (
      gitToolsReleaseAllows("repositorySettings", this.gitToolsQualification) &&
      available &&
      session.gitToolsRepositorySettingsAvailable?.() === true
    );
  }

  private gitToolsProjectPolicyFeature(session: Session, available: boolean) {
    return (
      gitToolsReleaseAllows("projectGitPolicy", this.gitToolsQualification) &&
      available &&
      session.gitToolsProjectGitPolicyAvailable?.() === true
    );
  }

  private gitToolsRemoteTagFeatures(session: Session, available: boolean) {
    return {
      gitToolsRemoteTagProtection:
        gitToolsReleaseAllows("remoteTagProtectionPreview", this.gitToolsQualification) &&
        available &&
        session.gitToolsRemoteTagProtectionAvailable?.() === true,
      gitToolsRemoteTagDeletion:
        gitToolsReleaseAllows("remoteTagDeletionPreview", this.gitToolsQualification) &&
        available &&
        session.gitToolsRemoteTagDeletionAvailable?.() === true,
    };
  }

  /** Preview, publish, stream and native preview capability flags (Owner and App-Only). */
  private appPreviewFeatures(session: Session): NonNullable<ServerInfoStatusPayload["features"]> {
    return {
      ...this.localPublishFeatures(),
      ...this.previewAccessFeatures(session),
      ...this.streamRemoteAppFeature(),
      ...this.hostAddonsFeature(),
      ...this.previewFeatures(),
      previewPerClientInstances: true,
      viewFocus: Boolean(this.browserToolsBroker),
      browserPressGuard: Boolean(this.browserToolsBroker),
      browserDeviceEmulation: Boolean(this.browserToolsBroker),
      agentWorkflowNavigation: Boolean(this.browserToolsBroker),
      nativePreviewFrames: true,
      nativePreviewDeviceInput: true,
      nativePreviewFold: Boolean(resolveDuoHelper(process.env)),
      nativePreviewIdle: true,
      previewIdleSettings: true,
      nativeProjectSetup: true,
      nativePreviewTabs: true,
      nativePreviewHostDevices: true,
      nativeSimulators: true,
      ...this.nativeWatchFeatures(),
      ...(this.nativePreview?.supportsBuildDiagnostics === true
        ? { nativeBuildDiagnostics: true }
        : {}),
      ...(this.nativePreview?.supportsLiveUpdates === true
        ? { nativePreviewLiveUpdates: true }
        : {}),
      ...(this.studioLocalPreview ? { studioLocalPreview: this.studioLocalPreview() } : {}),
    };
  }

  public setMediaRelay(
    service: import("../features/remote-desktop/remote-media/index.js").MediaRelayService,
  ): void {
    this.mediaRelay = service;
  }

  private toolDiagnosticsAvailable(): boolean {
    const hooks = this.agentManager as unknown as
      | { getToolConnectionLaunch?: unknown; getNativeMcpConnection?: unknown }
      | undefined;
    return (
      typeof hooks?.getToolConnectionLaunch === "function" &&
      typeof hooks?.getNativeMcpConnection === "function"
    );
  }

  public setNativeDevelopment(host: SessionOptions["nativeDevelopment"]): void {
    this.nativeDevelopment = host;
  }

  public setConnectedBuild(service: SessionOptions["connectedBuild"]): void {
    this.connectedBuild = service;
  }

  public setIntegrationContext(service: NonNullable<SessionOptions["integrationContext"]>): void {
    this.integrationContext = service;
  }

  public setEngineeringSourceObservation(
    owner: NonNullable<SessionOptions["engineeringSourceObservation"]>,
  ): void {
    this.engineeringSourceObservation = owner;
  }

  public setAgentHistoryCache(cache: NonNullable<SessionOptions["agentHistoryCache"]>): void {
    this.agentHistoryCache = cache;
  }

  public setSemanticSearch(service: NonNullable<SessionOptions["semanticSearch"]>): void {
    this.semanticSearch = service;
  }

  public setCloudCheckpoints(port: SessionOptions["cloudCheckpoints"]): void {
    this.cloudCheckpoints = port;
  }

  public setWorkspaceShare(service: SessionOptions["workspaceShare"]): void {
    this.workspaceShare = service;
  }

  public setTeamMemberOwner(owner: SessionOptions["teamMemberOwner"]): void {
    this.teamMemberOwner = owner;
  }

  private offersWorkspaceShare(session: Session): boolean {
    return Boolean(this.workspaceShare) && session.allowsPermission("daemon.manage");
  }

  public setProviderInstallation(service: HostProviderInstallation): void {
    this.providerInstallation = service;
  }

  public setConnectedCliAgents(service: NonNullable<SessionOptions["connectedCliAgents"]>): void {
    this.connectedCliAgents = service;
  }

  public setMcpOauth(service: NonNullable<SessionOptions["mcpOauth"]>): void {
    this.mcpOauth = service;
  }

  public setConnectors(service: NonNullable<SessionOptions["connectors"]>): void {
    this.connectors = service;
  }

  public setSpeechSettings(service: NonNullable<SessionOptions["speechSettings"]>): void {
    this.speechSettings = service;
  }

  public setWorkspaceManagement(service: NonNullable<SessionOptions["workspaceManagement"]>): void {
    this.workspaceManagement = service;
  }

  private workspaceManagementFeatures(
    session: Session,
  ): Partial<ServerInfoStatusPayload["features"]> {
    if (!this.workspaceManagement) return {};
    const features: Partial<ServerInfoStatusPayload["features"]> = {};
    // Session composes workspace.cleanup.* with the canonical archive hooks (workspace-cleanup/INTEGRATION.md).
    if (session.allowsWorkspaceManagement()) features.workspaceCleanup = true;
    if (this.workspaceManagement.artifacts && session.allowsWorkspaceManagement())
      features.artifacts = true;
    if (features.artifacts) features.artifactPageData = true;
    if (features.artifacts) features.artifactKeptFiles = true;
    if (this.workspaceManagement.relationships && session.allowsWorkspaceManagement())
      features.worktreeRelationships = true;
    if (session.allowsWorkspaceBoard()) {
      features.workspaceBoard = true;
      features.workspaceBoardLocalTasks = true;
      if (this.workspaceManagement.board.cardActivityAvailable)
        features.workspaceBoardCardActivity = true;
    }
    return features;
  }

  public setSkillProposals(service: SessionOptions["skillProposals"]): void {
    this.skillProposals = service;
  }

  public setSlackAgent(service: SessionOptions["slackAgent"]): void {
    this.slackAgent = service;
  }

  public setChannelAgent(service: SessionOptions["channelAgent"]): void {
    this.channelAgent = service;
  }

  public setA2A(service: SessionOptions["a2a"]): void {
    this.a2a = service;
  }

  public setExternalBots(service: SessionOptions["externalBots"]): void {
    this.externalBots = service;
  }

  public setBotCapabilities(services: BotsSessionServices): void {
    this.botCapabilities = services;
  }

  public setBotPages(service: NonNullable<SessionOptions["botPages"]>): void {
    this.botPages = service;
  }

  public setModelLending(service: { removePrincipal(principalId: string): void }): void {
    this.modelLending = service;
  }

  public setHarnessExperiments(service: NonNullable<SessionOptions["harnessExperiments"]>): void {
    this.harnessExperiments = service;
  }

  public setCredentialPool(service: NonNullable<SessionOptions["credentialPool"]>): void {
    this.credentialPool = service;
  }

  public setAmbleRouting(service: NonNullable<SessionOptions["ambleRouting"]>): void {
    this.ambleRouting = service;
  }

  public broadcast(message: WSOutboundMessage): void {
    // External setup producers (MCP and schedules) publish once, including when no
    // clients are connected. Session-owned observers perform the source routing.
    if (message.type === "session" && message.message.type === "workspace_setup_progress") {
      const { workspaceId, subscriptionId: _subscriptionId, ...snapshot } = message.message.payload;
      this.workspaceSetupObservation.publish(workspaceId, snapshot);
      return;
    }
    if (message.type === "session") {
      for (const connection of new Set(this.sessions.values())) {
        connection.session.publish(message.message);
      }
      return;
    }
    this.sendMessageToSockets(this.sessions.keys(), message);
  }

  public listSessions(): Session[] {
    return Array.from(
      new Set(
        [...this.sessions.values(), ...this.externalSessionsByKey.values()].map(
          (connection) => connection.session,
        ),
      ),
    );
  }

  public async publishWorkspaceUpdates(workspaceIds: Iterable<string>): Promise<void> {
    const ids = Array.from(workspaceIds);
    await Promise.all(
      this.listSessions().map(async (session) => {
        try {
          await session.emitWorkspaceUpdatesForExternalWorkspaceIds(ids);
        } catch (error) {
          this.logger.warn({ err: error }, "Failed to publish workspace updates");
        }
      }),
    );
  }

  public publishProjectUpdate(update: ProjectUpdate): void {
    for (const session of this.listSessions()) {
      void session
        .emitProjectUpdate(update)
        .catch((error) => this.logger.warn({ err: error }, "Failed to publish project update"));
    }
  }

  public publishScriptStatusUpdate(message: ScriptStatusUpdateMessage): void {
    for (const session of this.listSessions()) {
      session.emitServerMessage(message);
    }
  }

  public publishSpeechReadiness(readiness: SpeechReadinessSnapshot | null): void {
    this.updateServerCapabilities(
      buildServerCapabilities({
        readiness,
        managedVoice: this.managedVoice?.status(),
        managedVoiceDaily: this.managedVoice?.daily() ?? null,
      }),
    );
  }

  private currentSpeechCapabilities(): ServerCapabilities | undefined {
    return buildServerCapabilities({
      readiness: this.speech?.getReadiness() ?? null,
      managedVoice: this.managedVoice?.status(),
      managedVoiceDaily: this.managedVoice?.daily() ?? null,
    });
  }

  public setManagerHost(host: NonNullable<SessionOptions["managerHost"]>): void {
    this.managerHost = host;
  }

  public setManagerPeerHost(host: NonNullable<SessionOptions["managerPeerHost"]>): void {
    this.managerPeerHost = host;
  }

  /** Managed voice is injected before the first admission; its changes republish capabilities. */
  public setManagedVoice(runtime: ManagedVoiceRuntime): void {
    this.unsubscribeManagedVoice?.();
    this.managedVoice = runtime;
    this.unsubscribeManagedVoice = runtime.onChange(() => {
      this.updateServerCapabilities(this.currentSpeechCapabilities());
    });
    this.updateServerCapabilities(this.currentSpeechCapabilities());
  }

  /**
   * Re-publish `server_info` and re-check cross-host tool access. Called when the host's
   * verified entitlement lease changes, so a lapsed tier revokes lent routes without reconnecting.
   */
  /** Host-originated push with no prompt source, such as a preview becoming ready. */
  public quietHours() {
    return this.pushNotifications.quietHours?.() ?? null;
  }

  public sendPushNotification(
    payload: Parameters<PushNotificationSender["send"]>[0],
  ): Promise<void> {
    return this.pushNotificationSender.send(payload).then(() => undefined);
  }

  public refreshServerInfo(): void {
    for (const session of this.listSessions()) session.reconcileCrossHostToolAccess();
    this.broadcastCapabilitiesUpdate();
  }

  public updateServerCapabilities(capabilities: ServerCapabilities | null | undefined): void {
    const next = capabilities ?? undefined;
    if (areServerCapabilitiesEqual(this.serverCapabilities, next)) {
      return;
    }
    this.serverCapabilities = next;
    this.broadcastCapabilitiesUpdate();
  }

  public async attachExternalSocket(
    ws: WebSocketLike,
    metadata?: ExternalSocketMetadata,
    admission: SessionAdmission | null = null,
    initialHello?: WSHelloMessage,
  ): Promise<void> {
    if (metadata?.transport === "relay") {
      this.incrementRuntimeCounter("relayExternalSocketAttached");
    }
    await this.attachSocket(
      ws,
      undefined,
      metadata,
      false,
      admission ? { ...admission, isRemote: true } : admission,
      initialHello,
    );
  }

  public async attachPluginSocket(
    pluginId: string,
    ws: WebSocketLike,
  ): Promise<{ closed: Promise<void> }> {
    if (this.connectionLifecycle === "stopping") {
      throw new Error(`Cannot attach plugin session while shutting down: ${pluginId}`);
    }
    let resolve: () => void = () => undefined;
    const closed = new Promise<void>((finish) => {
      resolve = finish;
    });
    this.pluginSocketIds.set(ws, pluginId);
    this.pluginSocketCleanup.set(ws, resolve);
    try {
      await this.attachSocket(ws, undefined, undefined, true, {
        ...OWNER_SESSION_ADMISSION,
        authMethod: "plugin",
      });
    } catch (error) {
      this.pluginSocketIds.delete(ws);
      this.finishPluginSocketCleanup(ws);
      throw error;
    }
    return { closed };
  }

  /** Whether this device is connected with an app that predates `desktop.control`. */
  public isOlderScreenControlApp(principalId: string): boolean {
    return isOlderScreenControlApp(this.externalSessionsByKey.values(), principalId);
  }

  public updatePrincipalPermissions(
    principalId: string,
    permissions: readonly DaemonPermission[],
  ): void {
    if (permissions.length === 0) {
      try {
        this.modelLending?.removePrincipal(principalId);
      } catch (error) {
        this.logger.error(
          { err: error, principalId },
          "Failed to remove revoked model lending limits",
        );
      }
    }
    this.pushNotifications.revokePrincipal(principalId);
    if (!permissions.includes("daemon.manage")) {
      this.networkTunnel.revokePrincipal(principalId);
    }
    for (const [socket, link] of this.hostLinks) {
      if (this.sessions.get(socket)?.principalId === principalId) {
        link.close("permission_denied");
        this.hostLinks.delete(socket);
      }
    }
    for (const pending of this.pendingConnections.values()) {
      if (pending.admission?.principalId === principalId) {
        pending.admission = { ...pending.admission, permissions };
      }
    }
    for (const connection of new Set(this.externalSessionsByKey.values())) {
      if (connection.principalId === principalId) {
        connection.session.setPermissions(
          connection.permissionCeiling
            ? permissions.filter((permission) => connection.permissionCeiling!.includes(permission))
            : permissions,
        );
        if (permissions.length === 0) {
          for (const socket of connection.sockets) socket.close(4003, "OWNER_ACCESS_REVOKED");
        }
      }
    }
    this.broadcastCapabilitiesUpdate();
    this.connectedClientsNotifier.notify();
  }

  public prepareForShutdown(): void {
    this.connectionLifecycle = "stopping";
  }

  public beginAcceptingConnections(): void {
    if (this.connectionLifecycle === "starting") {
      this.connectionLifecycle = "accepting";
    }
  }

  /** An archived or removed workspace keeps no setup snapshot in daemon memory. */
  private forgetSetupOfInactiveWorkspaces(): (() => void) | null {
    return (
      this.workspaceRegistry.subscribeToMutations?.((mutation) => {
        if (mutation.kind === "archive" || mutation.kind === "remove") {
          this.workspaceSetupObservation.remove(mutation.workspaceId);
        }
      }) ?? null
    );
  }

  private clearMaintenanceTimers(): void {
    if (this.attachmentRetentionStart) {
      clearTimeout(this.attachmentRetentionStart);
      this.attachmentRetentionStart = null;
    }
    if (this.attachmentRetentionInterval) {
      clearInterval(this.attachmentRetentionInterval);
      this.attachmentRetentionInterval = null;
    }
    if (this.runtimeMetricsInterval) {
      clearInterval(this.runtimeMetricsInterval);
      this.runtimeMetricsInterval = null;
      this.suspendGapDetector.stop();
    }
    if (this.applicationSocketLeaseInterval) {
      clearInterval(this.applicationSocketLeaseInterval);
      this.applicationSocketLeaseInterval = null;
    }
  }

  public async close(): Promise<void> {
    this.prepareForShutdown();
    this.sharedQueueImageLifetime.abort();
    this.sharedQueue.close();
    this.videoThumbnails.dispose();
    this.networkTunnel.close();
    this.agentQueue.close();
    this.archiveHeads.close();
    this.connectedClientsNotifier.close();
    this.queueRetry.close();
    await this.agentMessages.close();
    await this.connectedHosts.close();
    this.pushNotifications.dispose();
    this.unsubscribeSpeechReadiness?.();
    this.unsubscribeSpeechReadiness = null;
    this.unsubscribeManagedVoice?.();
    this.unsubscribeManagedVoice = null;
    this.unsubscribeDaemonConfigChange?.();
    this.unsubscribeDaemonConfigChange = null;
    this.unsubscribePasswordChange?.();
    this.unsubscribePasswordChange = null;
    this.unsubscribeTerminalActivity?.();
    this.unsubscribeTerminalActivity = null;
    this.clearMaintenanceTimers();
    this.unsubscribeWorkspaceMutations?.();
    this.unsubscribeWorkspaceMutations = null;
    this.applicationSocketLease.clear();
    this.notifiedUnreadFinishAt.clear();
    this.flushRuntimeMetrics({ final: true });
    this.eventLoopDelayMonitor?.disable();
    this.eventLoopDelayMonitor = null;
    this.mainThreadStallMonitor?.stop();
    this.mainThreadStallMonitor = null;

    const uniqueConnections = new Set<SessionConnection>([
      ...this.sessions.values(),
      ...this.externalSessionsByKey.values(),
    ]);

    const pendingSockets = new Set<WebSocketLike>(this.pendingConnections.keys());
    for (const pending of this.pendingConnections.values()) {
      if (pending.helloTimeout) {
        clearTimeout(pending.helloTimeout);
        pending.helloTimeout = null;
      }
    }

    const cleanupPromises: Promise<void>[] = [];
    for (const connection of uniqueConnections) {
      if (connection.lifecycle === "reconnectable" && connection.externalDisconnectCleanupTimeout) {
        clearTimeout(connection.externalDisconnectCleanupTimeout);
        connection.externalDisconnectCleanupTimeout = null;
      }

      cleanupPromises.push(Promise.resolve(connection.session.cleanup()));
      for (const ws of connection.sockets) {
        cleanupPromises.push(this.closeSocketForShutdown(ws));
      }
    }

    for (const ws of pendingSockets) {
      cleanupPromises.push(this.closeSocketForShutdown(ws));
    }

    await Promise.all(cleanupPromises);
    this.providerSnapshotManager.destroy();
    await this.checkoutDiffManager.dispose();
    await this.workspaceGitService.dispose();
    await this.managedLocalModels.close();
    await this.workspaceEnvironmentsHost?.dispose().catch(() => undefined);
    this.pendingConnections.clear();
    this.sessions.clear();
    this.socketIdentities.clear();
    this.externalSessionsByKey.clear();
    this.wss.close();
  }

  private async closeSocketForShutdown(ws: WebSocketLike): Promise<void> {
    if (ws.readyState === 3) return; // WebSocket.CLOSED

    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await new Promise<void>((resolve, reject) => {
        timer = setTimeout(() => {
          try {
            ws.terminate?.();
            resolve();
          } catch (error) {
            reject(error);
          }
        }, SHUTDOWN_SOCKET_CLOSE_GRACE_MS);
        ws.once("close", () => resolve());
        ws.close();
      });
    } finally {
      clearTimeout(timer);
    }
  }

  private sendToClient(ws: WebSocketLike, message: WSOutboundMessage): void {
    this.sendMessageToSockets([ws], message, true);
  }

  private sendMessageToSockets(
    sockets: Iterable<WebSocketLike>,
    message: WSOutboundMessage,
    reportRejection = false,
  ): void {
    const prepared = this.prepareJsonDelivery(sockets, message, reportRejection);
    if (!prepared) return;
    this.sendJsonFrames(prepared.sockets, message, prepared.payload, prepared.bytes);
  }

  private sendJsonFrames(
    sockets: WebSocketLike[],
    message: WSOutboundMessage,
    payload: string,
    bytes: number,
  ): void {
    for (const ws of sockets) {
      this.sendFrameToClient(
        ws,
        payload,
        bytes,
        () => {
          this.runtimeMetrics.recordOutboundMessage(message, ws.bufferedAmount);
        },
        message.type === "session" ? message.message.type : message.type,
      );
    }
  }

  private prepareJsonDelivery(
    sockets: Iterable<WebSocketLike>,
    message: WSOutboundMessage,
    reportRejection: boolean,
  ): { sockets: WebSocketLike[]; payload: string; bytes: number } | null {
    const writableSockets = [...sockets].filter((ws) => {
      if (
        message.type === "session" &&
        this.sessions.get(ws)?.session.delivery.permits(ws, message.message) !== true
      ) {
        this.incrementRuntimeCounter("applicationJsonRejected");
        // Legacy broadcasts intentionally exclude modern sockets. Targeted failures are bugs.
        if (reportRejection)
          this.logger.warn(
            {
              messageType: message.message.type,
              status:
                message.message.type === "status" ? message.message.payload.status : undefined,
            },
            "ws_application_delivery_denied",
          );
        return false;
      }
      return this.ensureOutboundCapacity(ws, 0);
    });
    if (writableSockets.length === 0) {
      return null;
    }

    let payload: string;
    try {
      payload = JSON.stringify(message);
    } catch (err) {
      this.logger.warn({ err }, "ws_serialize_failed");
      this.answerUnserializableReply(writableSockets, message, err);
      return null;
    }

    return { sockets: writableSockets, payload, bytes: outboundFrameByteLength(payload) };
  }

  // Dropping a reply leaves its caller waiting for the RPC timeout. These sockets were already
  // admitted for the reply, so the error that replaces it needs no delivery check of its own.
  private answerUnserializableReply(
    sockets: WebSocketLike[],
    message: WSOutboundMessage,
    cause: unknown,
  ): void {
    if (message.type !== "session") return;
    for (const ws of sockets) {
      const request = this.sessions.get(ws)?.session.delivery.repliedRequest(message.message);
      if (!request) continue;
      const reply = wrapSessionMessage({
        type: "rpc_error",
        payload: {
          ...request,
          error: `Response could not be serialized: ${getErrorMessage(cause)}`,
          code: "response_serialization_failed",
        },
      });
      const frame = JSON.stringify(reply);
      this.sendJsonFrames([ws], reply, frame, outboundFrameByteLength(frame));
    }
  }

  private sendHelloResponse(
    ws: WebSocketLike,
    connection: SessionConnection,
    hello: WSHelloMessage,
  ): void {
    // server_info goes out before chunking or a codec applies, as a plain text frame. The client
    // learns our support from it, so it cannot decode an encoded server_info, and the relay E2EE
    // downgrade check reads it as text. frame-compression.e2e.test.ts guards this.
    this.sendToClient(ws, this.createServerInfoMessage(connection, ws));
    const transport = this.frameSocket(ws);
    transport.enabled = hello.capabilities?.[CLIENT_CAPS.binaryChunkingV1] === true;
    // COMPAT(frameCodecs): added in v0.20.0; older clients omit frame_codecs and stay uncompressed.
    const clientCodecs = hello.capabilities?.[CLIENT_CAPS.frameCodecs];
    transport.codec = Array.isArray(clientCodecs)
      ? this.frameCodecs.find((codec) => clientCodecs.includes(codec.id))
      : undefined;
  }

  private readonly frameCodecs: readonly FrameCodec[] = [createNodeDeflateRawCodec()];
  private readonly frameSockets = new WeakMap<WebSocketLike, FrameTransport>();

  private frameSocket(ws: WebSocketLike): FrameTransport {
    let transport = this.frameSockets.get(ws);
    if (!transport) {
      transport = new FrameTransport({
        frameBytes: ws.maxFrameBytes ?? 32 * 1024 * 1024,
        supportsConcurrentWrites: ws.supportsConcurrentWrites,
        onFailure: (err) => {
          // A high-water close already logged and closed this socket.
          if (err instanceof OutboundClosedError && err.alreadyLogged) return;
          this.closePhysicalSocket({
            ws,
            logMessage: "Closing physical WebSocket after outbound framing failure",
            logFields: { err },
          });
        },
        onProtocolError: () => {
          ws.close(1002, "Invalid frame transport");
        },
        send: (frame, waitForDrain) => {
          const params = {
            socket: ws,
            frame,
            onHighWater: () =>
              this.closeAtOutboundHighWater(
                ws,
                outboundFrameByteLength(frame),
                outboundMessageTypes.get(ws) ?? "binary",
              ),
          };
          if (waitForDrain)
            return sendBoundedPhysicalFrameAndWait(params).then((sent) => {
              if (!sent) throw new OutboundClosedError(highWaterLogged.has(ws));
              return undefined;
            });
          if (!sendBoundedPhysicalFrame(params))
            throw new OutboundClosedError(highWaterLogged.has(ws));
        },
        deliver: (frame) =>
          this.handleRawMessage(ws, typeof frame === "string" ? frame : Buffer.from(frame)),
      });
      this.frameSockets.set(ws, transport);
    }
    return transport;
  }

  private socketBufferedAmount(ws: WebSocketLike): number | null {
    const queued = this.frameSockets.get(ws)?.queuedByteLength ?? 0;
    if (typeof ws.bufferedAmount === "number") return ws.bufferedAmount + queued;
    return queued > 0 ? queued : null;
  }

  private sendSocketFrame(
    ws: WebSocketLike,
    frame: string | Uint8Array,
    bytes: number,
    waitForDrain = false,
    messageType = "binary",
  ): Promise<void> {
    const transport = this.frameSocket(ws);
    const admittedBytes = transport.isWriting
      ? bytes
      : Math.min(bytes, ws.maxFrameBytes ?? 32 * 1024 * 1024);
    if (!this.ensureOutboundCapacity(ws, admittedBytes, { messageType, frameBytes: bytes }))
      return Promise.reject(new OutboundClosedError(highWaterLogged.has(ws)));
    outboundMessageTypes.set(ws, messageType);
    return transport.send(frame, { waitForDrain, byteLength: bytes });
  }

  private async sendMessageToClientAndWait(
    ws: WebSocketLike,
    message: WSOutboundMessage,
  ): Promise<void> {
    const prepared = this.prepareJsonDelivery([ws], message, true);
    if (!prepared) throw new Error("Source message delivery unavailable");
    try {
      await this.sendSocketFrame(
        ws,
        prepared.payload,
        prepared.bytes,
        true,
        message.type === "session" ? message.message.type : message.type,
      );
      this.runtimeMetrics.recordOutboundMessage(message, ws.bufferedAmount);
    } catch (err) {
      this.logger.warn({ err }, "ws_send_failed");
      throw err;
    }
  }

  private sendBinaryToClient(ws: WebSocketLike, frame: Uint8Array, reportRejection = true): void {
    if (!this.sessions.get(ws)?.session.delivery.permitsBinary(ws, frame)) {
      this.incrementRuntimeCounter("applicationBinaryRejected");
      if (reportRejection)
        this.logger.warn({ bytes: frame.byteLength }, "ws_application_binary_delivery_denied");
      return;
    }
    this.sendFrameToClient(ws, frame, outboundFrameByteLength(frame), () => {
      this.runtimeMetrics.recordOutboundBinaryFrame(ws.bufferedAmount);
    });
  }

  private async sendBinaryToClientAndWait(ws: WebSocketLike, frame: Uint8Array): Promise<void> {
    if (!this.sessions.get(ws)?.session.delivery.permitsBinary(ws, frame)) {
      this.incrementRuntimeCounter("applicationBinaryRejected");
      this.logger.warn({ bytes: frame.byteLength }, "ws_application_binary_delivery_denied");
      return;
    }
    try {
      await this.sendSocketFrame(ws, frame, frame.byteLength, true);
      this.runtimeMetrics.recordOutboundBinaryFrame(ws.bufferedAmount);
    } catch (err) {
      this.logger.warn({ err }, "ws_send_failed");
      throw err;
    }
  }

  private sendFrameToClient(
    ws: WebSocketLike,
    frame: string | Uint8Array,
    frameBytes: number,
    recordSent: () => void,
    messageType = "binary",
  ): void {
    try {
      void this.sendSocketFrame(ws, frame, frameBytes, false, messageType).then(
        recordSent,
        (err) => {
          // The high-water close already logged the type and size of the rejected frame.
          if (err instanceof OutboundClosedError && err.alreadyLogged) return;
          this.logger.warn({ err }, "ws_send_failed");
        },
      );
    } catch (err) {
      if (err instanceof OutboundClosedError && err.alreadyLogged) return;
      this.logger.warn({ err }, "ws_send_failed");
    }
  }

  private ensureOutboundCapacity(
    ws: WebSocketLike,
    frameBytes: number,
    diagnostics: { messageType: string; frameBytes: number } = {
      messageType: "binary",
      frameBytes,
    },
  ): boolean {
    if (ws.readyState !== 1) return false;
    if (
      physicalSocketHasCapacity(
        { bufferedAmount: this.socketBufferedAmount(ws) ?? undefined },
        frameBytes,
      )
    )
      return true;

    this.closeAtOutboundHighWater(ws, diagnostics.frameBytes, diagnostics.messageType);
    return false;
  }

  /** Logs only the message type and encoded size, never the message contents. */
  private closeAtOutboundHighWater(
    ws: WebSocketLike,
    frameBytes: number,
    messageType: string,
  ): void {
    highWaterLogged.add(ws);
    this.closePhysicalSocket({
      ws,
      logMessage: "Closing physical WebSocket at outbound high-water mark",
      logFields: {
        messageType,
        frameBytes,
        bufferedAmount: ws.bufferedAmount,
        maxBufferedBytes: MAX_PHYSICAL_SOCKET_BUFFERED_BYTES,
      },
    });
  }

  private closePhysicalSocket(params: ClosePhysicalSocketParams): void {
    const { ws, logMessage, logFields } = params;
    this.applicationSocketLease.release(ws);
    if (ws.readyState !== 1) {
      return;
    }
    const identity = this.socketIdentities.get(ws);
    this.logger.warn(
      {
        ...(identity ? toConnectionLogFields(identity) : {}),
        ...logFields,
      },
      logMessage,
    );
    try {
      // A close frame queues behind application data, so it cannot enforce a
      // hard memory cutoff. Production transports expose terminate().
      if (ws.terminate) {
        ws.terminate();
      } else {
        ws.close();
      }
    } catch (err) {
      this.logger.warn(
        { err, ...(identity ? toConnectionLogFields(identity) : {}) },
        "ws_close_failed",
      );
    }
  }

  private sendToConnection(connection: SessionConnection, message: WSOutboundMessage): void {
    this.sendMessageToSockets(connection.sockets, message);
  }

  private sendBinaryToConnection(connection: SessionConnection, frame: Uint8Array): void {
    for (const ws of connection.sockets) {
      this.sendBinaryToClient(ws, frame, false);
    }
  }

  private async attachSocket(
    ws: WebSocketLike,
    request?: unknown,
    metadata?: ExternalSocketMetadata,
    allowDuringStartup = false,
    admission: SessionAdmission | null = null,
    initialHello?: WSHelloMessage,
  ): Promise<void> {
    if (
      this.connectionLifecycle === "stopping" ||
      (this.connectionLifecycle === "starting" && !allowDuringStartup)
    ) {
      try {
        ws.close(WS_CLOSE_SERVER_SHUTDOWN, "Server shutting down");
      } catch {
        // ignore close errors
      }
      return;
    }

    const requestMetadata = extractSocketRequestMetadata(request);
    const identity = createWebSocketConnectionIdentity(
      request,
      requestMetadata,
      metadata,
      admission,
    );
    if (requestMetadata.localEndpoint)
      this.socketLocalEndpoints.set(ws, requestMetadata.localEndpoint);
    this.socketIdentities.set(ws, identity);
    const connectionLogger = this.logger.child(toConnectionLogFields(identity));

    const pending: PendingConnection = {
      connectionLogger,
      helloTimeout: null,
      identity,
      admission,
      authenticating: false,
    };
    const timeout = setTimeout(() => {
      if (this.pendingConnections.get(ws) !== pending) {
        return;
      }
      pending.helloTimeout = null;
      this.pendingConnections.delete(ws);
      pending.connectionLogger.warn(
        { ...toConnectionLogFields(identity), timeoutMs: HELLO_TIMEOUT_MS },
        "Closing connection due to missing hello",
      );
      try {
        ws.close(WS_CLOSE_HELLO_TIMEOUT, "Hello timeout");
      } catch {
        // ignore close errors
      }
    }, HELLO_TIMEOUT_MS);
    pending.helloTimeout = timeout;
    (timeout as unknown as { unref?: () => void }).unref?.();

    this.pendingConnections.set(ws, pending);
    this.incrementRuntimeCounter("connectedAwaitingHello");
    this.bindSocketHandlers(ws);

    pending.connectionLogger.info(
      {
        ...toConnectionLogFields(identity),
        totalPendingConnections: this.pendingConnections.size,
      },
      "Client connected; awaiting hello",
    );
    if (initialHello) await this.handleHelloSafely({ ws, message: initialHello, pending });
  }

  private createSessionConnection(params: {
    ws: WebSocketLike;
    clientId: string;
    clientType: WSHelloMessage["clientType"];
    clientInfo: NonNullable<WSHelloMessage["clientInfo"]> | null;
    servesHostLink: boolean;
    appVersion: string | null;
    clientCapabilities: Record<string, unknown> | null;
    connectionLogger: pino.Logger;
    lifecycle: { kind: "reconnectable" } | { kind: "ephemeral-plugin"; pluginId: string };
    admission: SessionAdmission;
    identity: WebSocketConnectionIdentity;
  }): SessionConnection {
    const {
      ws,
      clientId,
      clientType,
      clientInfo,
      servesHostLink,
      appVersion,
      clientCapabilities,
      connectionLogger,
      lifecycle,
      admission,
      identity,
    } = params;
    let connection: SessionConnection | null = null;

    const session = this.createSocketSession({
      principalId: admission.principalId,
      clientId,
      appVersion,
      clientCapabilities,
      permissions: admission.permissions,
      isRemote: this.isRemoteAdmission(ws, admission),
      ...(admission.viewerDesktop ? { viewerDesktop: true as const } : {}),
      ...(admission.deviceToggles ? { deviceToggles: admission.deviceToggles } : {}),
      sourceId:
        lifecycle.kind === "ephemeral-plugin"
          ? `plugin:${lifecycle.pluginId}`
          : admission.principalId,
      computerCode: lifecycle.kind === "ephemeral-plugin",
      connectionLogger,
      listConnectedClients: (options) =>
        this.listConnectedClientsForSession(connection?.session ?? null, options),
      observeConnectedClients: (listener) => this.connectedClientsNotifier.observe(listener),
      getSessionIdForTunnel: () => connection?.session.getSessionId(),
      getPasswordStatus: () => this.passwordStore.getStatus(),
      setDaemonPassword: (input) => {
        if (!connection) {
          throw new Error("Session connection is not initialized");
        }
        return this.handleSessionSetDaemonPassword(connection, input);
      },
      onMessage: (msg) => {
        if (!connection) {
          return;
        }
        this.sendToConnection(
          connection,
          wrapSessionMessage(
            // COMPAT(lyreWireNames): a peer without `ambleProviderIds` (v0.1.11, or one that
            // cannot be identified) only knows `lyre-ai` / `lyre-routing`. Remove after 2027-05-16.
            session.supports(CLIENT_CAPS.ambleProviderIds) ? msg : legacyLyreWireProviderIds(msg),
          ),
        );
      },
      onMessageToSource: async (source, msg) => {
        if (!connection || !connection.sockets.has(source as WebSocketLike)) {
          return;
        }
        const sent = session.supportsForSource(CLIENT_CAPS.ambleProviderIds, source)
          ? msg
          : legacyLyreWireProviderIds(msg);
        if (sent !== msg) session.delivery.carryProof(msg, sent);
        await this.sendMessageToClientAndWait(source as WebSocketLike, wrapSessionMessage(sent));
      },
      onBinaryMessage: (frame) => {
        if (!connection) {
          return;
        }
        this.sendBinaryToConnection(connection, frame);
      },
      onBinaryMessageToSource: async (source, frame) => {
        if (!connection || !connection.sockets.has(source as WebSocketLike)) {
          throw new Error("File transfer source socket is no longer attached");
        }
        await this.sendBinaryToClientAndWait(source as WebSocketLike, frame);
      },
      getTransportBufferedAmount: (source) => {
        if (!connection) {
          return null;
        }
        if (source) return this.socketBufferedAmount(source as WebSocketLike);
        // Relay-attached sockets are a WebSocketLike that doesn't expose
        // bufferedAmount. Return null when no socket gives a signal so the
        // terminal fallback can't mistake "no signal" for "client keeping up";
        // a direct ws reports its real buffered bytes (0 when drained).
        let maxBuffered: number | null = null;
        for (const socket of connection.sockets) {
          const buffered = this.socketBufferedAmount(socket);
          if (buffered !== null) maxBuffered = Math.max(maxBuffered ?? 0, buffered);
        }
        return maxBuffered;
      },
      onLifecycleIntent: (intent) => {
        this.onLifecycleIntent?.(intent);
      },
      hubExecutionAgents: admission.hubExecutionAgents,
      hubRelationships: this.hubRelationships ?? undefined,
    });

    const base: SessionConnectionBase = {
      session,
      principalId: admission.principalId,
      authMethod: admission.authMethod ?? "paired",
      hubExecutionAgents: admission.hubExecutionAgents,
      sessionKey: sessionConnectionKey(
        admission.principalId,
        clientId,
        admission.authMethod ?? "paired",
        this.sessionStanding(ws, admission),
      ),
      clientId,
      clientType,
      clientInfo,
      servesHostLink,
      appVersion,
      clientCapabilities,
      connectedAt: new Date().toISOString(),
      viaSessionId: this.socketViaSessionIds.get(ws) ?? null,
      lastIdentity: this.toConnectedClientIdentity(ws, identity),
      connectionLogger,
      sockets: new Set([ws]),
    };
    connection =
      lifecycle.kind === "ephemeral-plugin"
        ? { ...base, lifecycle: "ephemeral-plugin", pluginId: lifecycle.pluginId }
        : { ...base, lifecycle: "reconnectable", externalDisconnectCleanupTimeout: null };
    session.updateClientCapabilities(clientCapabilities, ws, appVersion);
    return connection;
  }

  /** What a session fixes from its first connection, so only a matching one may resume it. */
  private sessionStanding(ws: WebSocketLike, admission: SessionAdmission): SessionStanding {
    return {
      isRemote: this.isRemoteAdmission(ws, admission),
      viewerDesktop: admission.viewerDesktop === true,
    };
  }

  /** Paired/external sockets are remote; only loopback and local IPC owner traffic is not. */
  private isRemoteAdmission(ws: WebSocketLike, admission: SessionAdmission): boolean {
    if (admission.isRemote === true) return true;
    const identity = this.socketIdentities.get(ws);
    return !!identity && (identity.transport !== "direct" || identity.peer === "external");
  }

  private createSocketSession(options: SocketSessionOptions): Session {
    const gitReplayRuntime = this.gitReplayRuntime;
    const session = new Session({
      connectedHosts: this.connectedHosts,
      tunnelManager: this.tunnelManager ?? undefined,
      mcpServer: this.mcpServer,
      getSourceLocalEndpoint: (source) => this.socketLocalEndpoints.get(source),
      isSourceOnRelay: (source) => this.isSourceOnRelay(source),
      getConnectedHostBufferedAmount: () => {
        let total = 0;
        for (const socket of this.sessions.keys()) {
          if (socket instanceof VirtualHostSocket) continue;
          const buffered = this.socketBufferedAmount(socket);
          if (buffered === null) return null;
          total += buffered;
        }
        return total;
      },
      sourceId: options.sourceId,
      computerCode: options.computerCode,
      browserToolsBroker: this.browserToolsBroker,
      workOnThisComputerBroker: this.workOnThisComputerBroker,
      computerUse: this.computerUse,
      agentPreviewActivity: this.agentPreviewActivity,
      messageReactions: this.messageReactions,
      hostMemory: this.hostMemory,
      chatArtifacts: this.chatArtifacts,
      clientId: options.clientId,
      appVersion: options.appVersion,
      clientCapabilities: options.clientCapabilities,
      permissions: options.permissions,
      deviceToggles: options.deviceToggles,
      onMessage: options.onMessage,
      onMessageToSource: options.onMessageToSource,
      onBinaryMessage: options.onBinaryMessage,
      onBinaryMessageToSource: options.onBinaryMessageToSource,
      getTransportBufferedAmount: options.getTransportBufferedAmount,
      onLifecycleIntent: options.onLifecycleIntent,
      logger: options.connectionLogger.child({ module: "session" }),
      publishWorkspaceArchiveUpdates: (workspaceIds) => this.publishWorkspaceUpdates(workspaceIds),
      onWorkspaceRecovered: async (workspace) => {
        await Promise.all(
          this.listSessions().map((activeSession) =>
            activeSession.refreshRecoveredWorkspaceForExternalMutation(workspace),
          ),
        );
      },
      publishScriptStatusUpdate: (message) => this.publishScriptStatusUpdate(message),
      downloadTokenStore: this.downloadTokenStore,
      createNetworkTunnelTicket: (permissions) =>
        this.networkTunnel.createTicket({
          principalId: options.principalId,
          permissions,
          sessionId: options.getSessionIdForTunnel?.(),
        }),
      pushNotifications: this.pushNotifications,
      ...(this.voipRing ? { voipRing: this.voipRing } : {}),
      paseoHome: this.paseoHome,
      worktreesRoot: this.worktreesRoot,
      agentManager: this.agentManager,
      agentStorage: this.agentStorage,
      messageReceipts: this.messageReceipts,
      agentMessages: this.agentMessages,
      queuedDetails: this.queuedDetails,
      queuedTurns: this.queuedTurns,
      preLoadSaves: this.preLoadSaves,
      agentQueue: this.agentQueue,
      archiveHeads: this.archiveHeads,
      workspaceFileObserver: this.workspaceFileObserver,
      languageServices: this.languageServices,
      projectConfigStore: this.projectConfigStore,
      creationService: this.creationService,
      projectRegistry: this.projectRegistry,
      projectIconStore: this.projectIconStore,
      workspaceRegistry: this.workspaceRegistry,
      workspaceBaseBranch: this.workspaceBaseBranch,
      workspaceLabelService: this.workspaceLabelService ?? undefined,
      workspaceEnvironments: this.workspaceEnvironmentsHost,
      ambleRouting: this.ambleRouting,
      credentialPool: this.credentialPool,
      harnessExperiments: this.harnessExperiments,
      botPages: this.botPages,
      botCapabilities: this.botCapabilities,
      slackAgent: this.slackAgent,
      skillProposals: this.skillProposals,
      channelAgent: this.channelAgent,
      a2a: this.a2a,
      externalBots: this.externalBots,
      workspaceManagement: this.workspaceManagement,
      speechSettings: this.speechSettings,
      mcpOauth: this.mcpOauth,
      connectors: this.connectors,
      connectedCliAgents: this.connectedCliAgents,
      sharedQueue: this.sharedQueue,
      videoThumbnails: this.videoThumbnails,
      sidebarSync: this.sidebarSync,
      ownerAccountTransfer: this.ownerAccountTransfer,
      providerInstallation: this.providerInstallation,
      workspaceShare: this.workspaceShare,
      teamMemberOwner: this.teamMemberOwner,
      cloudCheckpoints: this.cloudCheckpoints,
      cloudRuntimeAdmission: this.cloudRuntimeAdmission,
      semanticSearch: this.semanticSearch,
      agentHistoryCache: this.agentHistoryCache,
      integrationContext: this.integrationContext,
      engineeringSourceObservation: this.engineeringSourceObservation,
      crossHostToolAccess: createCrossHostToolAccess(() => this.getHostTier?.()),
      connectedBuild: this.connectedBuild,
      nativeDevelopment: this.nativeDevelopment,
      mediaRelay: this.mediaRelay,
      nativePreview: this.nativePreview,
      localPublish: this.localPublish,
      viewerApps: this.viewerApps,
      previewAccessManagement: this.previewAccessManagement,
      appIdle: this.appIdle,
      wholeDesktop: this.wholeDesktop,
      remoteAccessTime: this.remoteAccessTime,
      desktopIsRemote: (source) => !isUnmeteredViewingRoute(this.viewingRouteForSocket(source)),
      desktopTimeMetered: (source) => isTimeMeteredViewingRoute(this.viewingRouteForSocket(source)),
      remoteViewingRoute: (source) => this.viewingRouteForSocket(source),
      desktopRelayAllowed: (source) => {
        const transport = this.socketIdentities.get(source as WebSocketLike)?.transport;
        return allowsDesktopRelay(transport, this.getHostTier?.());
      },
      streamControlPlane: this.streamControlPlane,
      streamEngineRegistry: this.streamEngineRegistry,
      previewRtc: this.previewRtc,
      viewerDesktop: options.viewerDesktop,
      onGitToolsReadinessChanged: () => this.broadcastCapabilitiesUpdate(),
      gitToolsQualification: this.gitToolsQualification,
      trustedGitReplayRuntime: gitReplayRuntime
        ? () => gitReplayRuntime.trustedRuntime()
        : undefined,
      getClientPreviewDiagnostics: this.getClientPreviewDiagnostics,
      botTakeoverClient: (source) => {
        const socket = source as WebSocketLike;
        const admission = this.socketAdmissions.get(socket);
        const identity = this.socketIdentities.get(socket);
        // A reconnectable session can serve several sockets. Use the source of this request.
        if (!admission || !identity) return { remote: true, app: false };
        return {
          remote: this.isRemoteAdmission(socket, admission),
          app: identity.clientType === "browser" || identity.clientType === "mobile",
        };
      },
      previewInactivityRoute: (source) => {
        if (
          this.pluginSocketIds.has(source as WebSocketLike) ||
          !this.sessions.has(source as WebSocketLike)
        )
          return "unknown";
        const transport = this.socketIdentities.get(source as WebSocketLike)?.transport;
        if (transport === "direct") return "local";
        if (transport === "relay") return "relay";
        return "unknown";
      },
      principalId: options.principalId,
      isRemote: options.isRemote === true,
      revalidatePrincipal: this.revalidatePrincipal,
      isHostAccountPrincipal: this.isHostAccountPrincipal,
      pairedDeviceManagement: this.pairedDeviceManagement,
      ...(this.hostWake ? { hostWake: this.hostWake } : {}),
      ...(this.managedVoice ? { managedVoice: this.managedVoice } : {}),
      ...(this.managerHost ? { managerHost: this.managerHost } : {}),
      ...(this.managerPeerHost ? { managerPeerHost: this.managerPeerHost } : {}),
      ...(this.lockedHost ? { lockedHost: this.lockedHost } : {}),
      accountTransferTransport: (source) => {
        if (
          this.pluginSocketIds.has(source as WebSocketLike) ||
          !this.sessions.has(source as WebSocketLike)
        )
          return null;
        const identity = this.socketIdentities.get(source as WebSocketLike);
        if (!identity) return null;
        return identity.transport === "direct" ? "local" : "relay";
      },
      managedLocalModels: this.managedLocalModels,
      directorySync: this.directorySync,
      scheduleService: this.scheduleService,
      checkoutDiffManager: this.checkoutDiffManager,
      github: this.github,
      workspaceGitService: this.workspaceGitService,
      workspaceRuntimeStore: this.workspaceRuntimeStore,
      workspaceAutoName: this.workspaceAutoName,
      daemonConfigStore: this.daemonConfigStore,
      pluginRuntime: this.pluginRuntime,
      orchestrationSkills: this.orchestrationSkills,
      peerRuntime: this.peerRuntime,
      mcpBaseUrl: this.mcpBaseUrl,
      stt: () => this.speech?.resolveStt() ?? null,
      sttLanguage: this.speech?.resolveSttLanguage() ?? "en",
      tts: () => this.speech?.resolveTts() ?? null,
      speechModels: this.speech,
      terminalManager: this.terminalManager,
      providerSnapshotManager: this.providerSnapshotManager,
      hubExecutionAgents: options.hubExecutionAgents,
      hubRelationships: options.hubRelationships,
      serviceProxy: this.serviceProxy ?? undefined,
      serviceProxyPublicBaseUrl: this.serviceProxyPublicBaseUrl,
      scriptRuntimeStore: this.scriptRuntimeStore ?? undefined,
      workspaceSetupObservation: this.workspaceSetupObservation,
      workspaceSetupRuntime: this.workspaceSetupRuntime,
      workspaceArchiveOperations: this.workspaceArchiveOperations,
      createWorkspaceArchive: this.createWorkspaceArchive,
      onBranchChanged: this.onBranchChanged ?? undefined,
      getDaemonTcpPort: this.getDaemonTcpPort ?? undefined,
      getDaemonTcpHost: this.getDaemonTcpHost ?? undefined,
      resolveScriptHealth: this.resolveScriptHealth ?? undefined,
      voice: {
        turnDetection: () => this.speech?.resolveTurnDetection() ?? null,
      },
      voiceBridge: {
        registerVoiceSpeakHandler: (agentId, handler) => {
          if (this.voiceSpeakHandlers.has(agentId))
            throw new Error("Voice mode is already active for this agent");
          this.voiceSpeakHandlers.set(agentId, handler);
        },
        unregisterVoiceSpeakHandler: (agentId) => {
          this.voiceSpeakHandlers.delete(agentId);
        },
        registerVoiceCallerContext: (agentId, context) => {
          this.voiceCallerContexts.set(agentId, context);
        },
        unregisterVoiceCallerContext: (agentId) => {
          this.voiceCallerContexts.delete(agentId);
        },
      },
      dictation:
        this.dictation || this.speech
          ? {
              finalTimeoutMs: this.dictation?.finalTimeoutMs,
              stt: () => this.speech?.resolveDictationStt() ?? null,
              sttLanguage: this.speech?.resolveDictationSttLanguage(),
              getSpeechReadiness: () => this.speech!.getReadiness(),
            }
          : undefined,
      serverId: this.serverId,
      daemonVersion: this.daemonVersion,
      daemonRuntimeConfig: this.daemonRuntimeConfig,
      getWebSocketRuntimeMetrics: () => this.lastRuntimeMetricsSnapshot,
      listConnectedClients: options.listConnectedClients,
      observeConnectedClients: options.observeConnectedClients,
      getPasswordStatus: options.getPasswordStatus,
      setDaemonPassword: options.setDaemonPassword,
    });
    return session;
  }

  private toConnectedClientIdentity(
    ws: WebSocketLike,
    identity: WebSocketConnectionIdentity | undefined,
  ): ConnectedClientIdentity | null {
    if (!identity) return null;
    const localEndpoint = this.socketLocalEndpoints.get(ws);
    return {
      transport: identity.transport,
      peer: identity.peer,
      ...(identity.userAgent ? { userAgent: identity.userAgent } : {}),
      ...(identity.remoteAddress ? { remoteAddress: identity.remoteAddress } : {}),
      ...(localEndpoint ? { localEndpoint } : {}),
    };
  }

  private listConnectedClientsForSession(
    callerSession: Session | null,
    options?: { includeInternal?: boolean },
  ) {
    const allConnections = new Set<SessionConnection>([
      ...this.sessions.values(),
      ...this.externalSessionsByKey.values(),
    ]);

    const records: ConnectedClientRecord[] = [];
    for (const connection of allConnections) {
      let servesHostLink = connection.servesHostLink;
      let identity = connection.lastIdentity;
      let liveViaSessionId: string | null = null;
      for (const socket of connection.sockets) {
        if (this.hostLinks.has(socket)) servesHostLink = true;
        if (!liveViaSessionId) {
          liveViaSessionId = this.socketViaSessionIds.get(socket) ?? null;
        }
        const current = this.toConnectedClientIdentity(socket, this.socketIdentities.get(socket));
        if (current) identity = current;
      }
      const viaSessionId = connection.sockets.size > 0 ? liveViaSessionId : connection.viaSessionId;
      records.push({
        sessionId: connection.session.getSessionId(),
        clientId: connection.clientId,
        principalId: connection.principalId,
        authMethod: connection.authMethod,
        clientType: connection.clientType,
        clientInfo: connection.clientInfo,
        appVersion: connection.appVersion,
        permissions: connection.session.getPermissions(),
        connectedAt: connection.connectedAt,
        socketCount: connection.sockets.size,
        isCurrentSession: callerSession !== null && connection.session === callerSession,
        isEphemeralPlugin: connection.lifecycle === "ephemeral-plugin",
        pluginId: connection.lifecycle === "ephemeral-plugin" ? connection.pluginId : null,
        viaSessionId,
        servesHostLink,
        identity,
      });
    }

    return buildConnectedClientsSnapshot(records, {
      includeInternal: options?.includeInternal === true,
      isTailscaleEndpoint: (localEndpoint) =>
        this.daemonRuntimeConfig?.isTailscaleEndpoint?.(localEndpoint) === true,
    });
  }

  private clearPendingConnection(ws: WebSocketLike): PendingConnection | null {
    const pending = this.pendingConnections.get(ws);
    if (!pending) {
      return null;
    }
    if (pending.helloTimeout) {
      clearTimeout(pending.helloTimeout);
      pending.helloTimeout = null;
    }
    this.pendingConnections.delete(ws);
    return pending;
  }

  private async handleHello(params: {
    ws: WebSocketLike;
    message: WSHelloMessage;
    pending: PendingConnection;
  }): Promise<void> {
    const { ws, message, pending } = params;

    if (message.protocolVersion < 1) {
      this.clearPendingConnection(ws);
      pending.connectionLogger.warn(
        {
          receivedProtocolVersion: message.protocolVersion,
          expectedProtocolVersion: WS_PROTOCOL_VERSION,
        },
        "Rejected hello due to protocol version mismatch",
      );
      await this.rejectHello(ws, message, { reason: "incompatible_protocol", accepts: [] });
      return;
    }

    pending.authenticating = true;
    if (!pending.admission && !(await this.admitPendingHello(ws, message, pending))) return;

    const clientId = message.clientId.trim();
    if (clientId.length === 0) {
      this.clearPendingConnection(ws);
      pending.connectionLogger.warn("Rejected hello with empty clientId");
      try {
        ws.close(WS_CLOSE_INVALID_HELLO, "Invalid hello");
      } catch {
        // ignore close errors
      }
      return;
    }

    const pluginId = this.pluginSocketIds.get(ws);
    const expectedPluginClientId = pluginId ? createPluginClientId(pluginId) : null;
    if (
      (expectedPluginClientId !== null && clientId !== expectedPluginClientId) ||
      (expectedPluginClientId === null && isPluginClientId(clientId))
    ) {
      this.clearPendingConnection(ws);
      pending.connectionLogger.warn({ clientId }, "Rejected reserved plugin clientId");
      ws.close(WS_CLOSE_INVALID_HELLO, "Invalid plugin clientId");
      return;
    }

    this.clearPendingConnection(ws);
    const admitted = applySessionPermissionCeiling(pending.admission, message.sessionPermissions);
    pending.admission = admitted;
    this.socketAdmissions.set(ws, admitted);
    pending.identity.clientId = clientId;
    pending.identity.clientType = message.clientType;
    if (message.appVersion) {
      pending.identity.appVersion = message.appVersion;
    }
    const sessionKey = sessionConnectionKey(
      admitted.principalId,
      clientId,
      admitted.authMethod ?? "paired",
      this.sessionStanding(ws, admitted),
    );
    const existing = pluginId ? undefined : this.externalSessionsByKey.get(sessionKey);
    if (existing) {
      this.resumeSession({ ws, message, pending, existing });
      return;
    }

    const connectionLogger = pending.connectionLogger.child({ clientId });
    this.incrementRuntimeCounter("helloNew");
    const connection = this.createSessionConnection({
      ws,
      clientId,
      clientType: message.clientType,
      clientInfo: message.clientInfo ?? null,
      servesHostLink: message.hostLink === true,
      appVersion: message.appVersion ?? null,
      clientCapabilities: message.capabilities ?? null,
      connectionLogger,
      lifecycle: pluginId ? { kind: "ephemeral-plugin", pluginId } : { kind: "reconnectable" },
      admission: admitted,
      identity: pending.identity,
    });
    connection.permissionCeiling = message.sessionPermissions;
    connection.session.setRouted(message.routed === true);
    this.assignHostSource(connection, message, admitted.principalId, pluginId);
    this.sessions.set(ws, connection);
    if (connection.lifecycle === "reconnectable") {
      this.externalSessionsByKey.set(sessionKey, connection);
    }
    pending.identity.sessionId = connection.session.getSessionId();
    this.sendHelloResponse(ws, connection, message);
    this.connectedClientsNotifier.notify();
    connection.connectionLogger.info(
      {
        ...toConnectionLogFields(pending.identity),
        resumed: false,
        totalSessions: this.sessions.size,
      },
      "Client connected via hello",
    );
  }

  /**
   * Host-owned state shown in server_info. It reads the persisted config, which can be corrupt
   * or mid-edit; that must not refuse a new session (an explicit config read reports it), so the
   * field is omitted instead.
   */
  private readHostState<K extends string, S>(
    key: K,
    source: { state(): S } | undefined,
  ): Partial<Record<K, S>> {
    if (!source) return {};
    try {
      return { [key]: source.state() } as Record<K, S>;
    } catch (error) {
      this.logger.warn({ err: error, key }, "Host state unreadable; omitting it from server_info");
      return {};
    }
  }

  private handleHelloSafely(params: {
    ws: WebSocketLike;
    message: WSHelloMessage;
    pending: PendingConnection;
  }): Promise<void> {
    return this.handleHello(params).catch((error: unknown) => {
      try {
        this.handleRawMessageError({
          ws: params.ws,
          data: "",
          error,
          log: params.pending.connectionLogger,
        });
      } catch {
        // The error reporter must not turn a connection failure into a process failure.
      } finally {
        try {
          params.ws.close(WS_CLOSE_INVALID_HELLO, "Invalid hello");
        } catch {
          // The transport may already be closed.
        }
      }
    });
  }

  private async admitPendingHello(
    ws: WebSocketLike,
    message: WSHelloMessage,
    pending: PendingConnection,
  ): Promise<boolean> {
    if (pending.admission) return true;
    try {
      const versionBefore = this.passwordStore.getVersion();
      const passwordHash = this.passwordStore.getPasswordHash();
      // Failed attempts are paced per source; relay sockets carry no address of their own.
      const sourceKey =
        pending.identity.transport === "relay"
          ? "relay"
          : passwordSourceKeyForIp(pending.identity.remoteAddress, "direct");
      const resolved = await resolveSessionAdmission({
        credential: message.auth,
        passwordHash,
        verifyPassword: (candidate) => this.passwordStore.verify(candidate, { sourceKey }),
      });
      if (this.pendingConnections.get(ws) !== pending) return false;
      if ("rejection" in resolved) {
        this.clearPendingConnection(ws);
        if (resolved.rejection === "throttled") {
          this.closeThrottledHello(ws);
        } else {
          await this.rejectHello(ws, message, {
            reason: resolved.rejection,
            accepts: ["password"],
          });
        }
        return false;
      }
      if (
        resolved.admission.authMethod !== "local_credential" &&
        resolved.admission.authMethod !== "hub" &&
        this.passwordStore.getVersion() !== versionBefore &&
        (this.passwordStore.getPasswordHash() || resolved.admission.authMethod === "password")
      ) {
        this.clearPendingConnection(ws);
        await this.rejectHello(ws, message, {
          reason: message.auth ? "incorrect_password" : "password_required",
          accepts: ["password"],
        });
        return false;
      }
      pending.admission = resolved.admission;
      return true;
    } catch (error) {
      pending.connectionLogger.error({ err: error }, "Failed to resolve hello credential");
      if (this.pendingConnections.get(ws) === pending) {
        this.clearPendingConnection(ws);
        await this.rejectHello(ws, message, {
          reason: "incorrect_password",
          accepts: ["password"],
        });
      }
      return false;
    }
  }

  private closeThrottledHello(ws: WebSocketLike): void {
    try {
      ws.close(WS_CLOSE_TRY_AGAIN_LATER, "Too many password attempts");
    } catch {
      // Ignore a transport that closed while the rejection was sent.
    }
  }

  private async rejectHello(
    ws: WebSocketLike,
    hello: WSHelloMessage,
    rejection: HelloRejectionSpec,
  ): Promise<void> {
    const frame = formatHelloRejectedFrame(hello, rejection);
    if (frame) {
      try {
        await ws.send(JSON.stringify(frame));
      } catch {
        // The close reason remains the compatibility signal.
      }
    }
    const closeReason = closeReasonForHelloRejection(rejection.reason);
    try {
      ws.close(
        rejection.reason === "incompatible_protocol"
          ? WS_CLOSE_INCOMPATIBLE_PROTOCOL
          : WS_CLOSE_DAEMON_AUTH_FAILED,
        closeReason,
      );
    } catch {
      // Ignore a transport that closed while the rejection was sent.
    }
  }

  private resumeSession(params: {
    ws: WebSocketLike;
    message: WSHelloMessage;
    pending: PendingConnection;
    existing: ReconnectableSessionConnection;
  }): void {
    const { ws, message, pending, existing } = params;
    this.incrementRuntimeCounter("helloResumed");
    if (existing.externalDisconnectCleanupTimeout) {
      clearTimeout(existing.externalDisconnectCleanupTimeout);
      existing.externalDisconnectCleanupTimeout = null;
    }
    for (const socket of existing.sockets) {
      this.hostLinks.get(socket)?.close("permission_denied");
      this.hostLinks.delete(socket);
    }
    existing.permissionCeiling = message.sessionPermissions;
    existing.authMethod = pending.admission?.authMethod ?? existing.authMethod;
    existing.clientType = message.clientType;
    if (message.clientInfo) existing.clientInfo = message.clientInfo;
    if (message.hostLink) existing.servesHostLink = true;
    existing.viaSessionId = this.socketViaSessionIds.get(ws) ?? null;
    existing.lastIdentity = this.toConnectedClientIdentity(ws, pending.identity);
    existing.session.setPermissions(pending.admission!.permissions);
    existing.session.setRouted(message.routed === true);
    this.assignHostSource(existing, message, pending.admission!.principalId);
    const newAppVersion = message.appVersion ?? null;
    if (newAppVersion && newAppVersion !== existing.appVersion) {
      existing.appVersion = newAppVersion;
      existing.session.updateAppVersion(newAppVersion);
    }
    const newClientCapabilities = message.capabilities ?? null;
    // COMPAT(selectiveAgentTimeline): added in v0.1.106. Every capable resumed
    // hello resets membership before server_info so stale retained-session
    // state cannot leak. Remove after 2027-01-12.
    existing.session.updateClientCapabilities(newClientCapabilities, ws, newAppVersion);
    if (
      JSON.stringify(existing.clientCapabilities ?? null) !==
      JSON.stringify(newClientCapabilities ?? null)
    ) {
      existing.clientCapabilities = newClientCapabilities;
    }
    existing.sockets.add(ws);
    this.sessions.set(ws, existing);
    pending.identity.sessionId = existing.session.getSessionId();
    this.sendHelloResponse(ws, existing, message);
    this.connectedClientsNotifier.notify();
    pending.connectionLogger.info(
      {
        ...toConnectionLogFields(pending.identity),
        resumed: true,
        totalSessions: this.sessions.size,
      },
      "Client connected via hello",
    );
  }

  private assignHostSource(
    connection: SessionConnection,
    hello: WSHelloMessage,
    principalId: string,
    pluginId?: string,
  ): void {
    if (pluginId) return;
    const producer = hello.producer;
    const sourceId =
      hello.routed && producer
        ? `route:${[principalId, producer.serverId, producer.sourceId].map(encodeURIComponent).join(":")}`
        : principalId;
    connection.session.setHostSource(sourceId);
  }

  private appActionFeatures(session: Session): NonNullable<ServerInfoStatusPayload["features"]> {
    return {
      appActionPolicy: true,
      desktopControlPolicy: true,
      shareAppAllowed: session.allowsAppAction("shareApp"),
      publishAllowed: session.allowsAppAction("publish"),
    };
  }

  /** Set once the relay door has refused an older app; nothing about that app is kept. */
  private olderRelayDeviceRefused = false;

  public noteOlderRelayDeviceRefused(): void {
    if (this.olderRelayDeviceRefused) return;
    this.olderRelayDeviceRefused = true;
    this.broadcastCapabilitiesUpdate();
  }

  private olderRelayDeviceFeatures(
    session: Session,
  ): NonNullable<ServerInfoStatusPayload["features"]> {
    return this.olderRelayDeviceRefused && session.allowsPermission("daemon.manage")
      ? { relayOlderDeviceRefused: true }
      : {};
  }

  private pairedDeviceFeatures(session: Session): NonNullable<ServerInfoStatusPayload["features"]> {
    return this.pairedDeviceManagement && session.allowsPairedDeviceManagement()
      ? {
          pairedDeviceManagement: true,
          deviceToggles: true,
          devicePermissions: true,
          deviceInvitationPermissions: true,
          deviceConnectedAccounts: true,
        }
      : {};
  }

  /** COMPAT(storageDiagnostics): additive counts for managing sessions; no file names. */
  private storageDiagnosticsFor(session: Session): {
    storage?: {
      quarantinedRecords: { agents: number; schedules: number; managedProcesses: number };
    };
  } {
    if (!this.storageDiagnostics || !isManagingSession(session)) return {};
    const { agents, schedules, managedProcesses } = this.storageDiagnostics();
    if (agents + schedules + managedProcesses === 0) return {};
    return { storage: { quarantinedRecords: { agents, schedules, managedProcesses } } };
  }

  /** COMPAT(recoveredDatabase): names a folder, so it goes to managing sessions only. */
  private recoveredDatabaseFor(session: Session): { recoveredDatabase?: RecoveredDatabaseNotice } {
    return this.recoveredDatabase && isManagingSession(session)
      ? { recoveredDatabase: this.recoveredDatabase }
      : {};
  }

  /** COMPAT(restartRecovery): names chats, so it goes to managing sessions only. */
  private restartRecoveryFor(session: Session): { restartRecovery?: RestartRecoveryNotice } {
    return this.restartRecovery && isManagingSession(session)
      ? { restartRecovery: this.restartRecovery }
      : {};
  }

  /** The key browsers subscribe with; absent where the host composes no web push. */
  private webPushFeature(): { webPushPublicKey: string | undefined } {
    return { webPushPublicKey: this.pushNotifications?.webPushPublicKey?.() };
  }

  private buildServerInfoStatusPayload(connection: SessionConnection): ServerInfoStatusPayload {
    const session = connection.session;
    const passwordStatus = this.passwordStore.getStatus();
    const platform = resolveDaemonPlatform();
    const hostTier = this.getHostTier?.();
    const displayName = this.daemonConfigStore.get().displayName;
    const machineKind = getCachedHostMachineKind();
    return applyHostEditionFeatures({
      status: "server_info",
      protocolVersion: WS_PROTOCOL_VERSION,
      serverId: this.serverId,
      hostname: resolveDaemonHostDisplayName(undefined, displayName),
      ...(platform ? { platform } : {}),
      // COMPAT(hostTier): display-only verified host lease tier, added 2026-09-17.
      ...(hostTier === "free" ||
      hostTier === "premium" ||
      hostTier === "business" ||
      hostTier === "ai"
        ? { hostTier }
        : {}),
      version: this.daemonVersion,
      ...(machineKind ? { machineKind } : {}),
      sourceId: session.getHostSourceId(),
      // COMPAT(permissionsManage): older clients reject the whole message over an unknown name.
      permissions: permissionsForClient(session),
      ...this.authenticatedRoutes?.(),
      ...this.storageDiagnosticsFor(session),
      ...this.recoveredDatabaseFor(session),
      ...this.restartRecoveryFor(session),
      // COMPAT(desktopManaged): added in v0.1.X, remove optional parsing after 2027-01-16.
      desktopManaged: this.daemonRuntimeConfig?.desktopManaged === true,
      ...operatorPolicyServerInfo(),
      // COMPAT(cloud-location): added in v0.1.9, remove after 2027-06-30. Display-only.
      ...(this.cloudComputerId
        ? {
            cloudComputer: {
              id: this.cloudComputerId,
              name: resolveDaemonHostDisplayName(undefined, displayName) || this.cloudComputerId,
            },
          }
        : {}),
      passwordConfigured: passwordStatus.configured,
      passwordManagedByEnv: passwordStatus.managedByEnv,
      localCredentialAuth: connection.authMethod === "local_credential",
      ...(this.serverCapabilities ? { capabilities: this.serverCapabilities } : {}),
      features: {
        // COMPAT(ambleWireNames): this host reads Amble message types; see amble-wire-names.ts.
        ambleWireNames: true,
        connectedHosts: true,
        hostMultiplexing: true,
        // COMPAT(defaultSystemPrompt): added in v0.23.0, remove gate after 2027-06-30.
        defaultSystemPrompt: true,
        hostRemoteAccessPolicy: true,
        // COMPAT(agentReplyAlwaysSteer): added in Amble 0.2.9, remove gate after 2027-12-01.
        agentReplyAlwaysSteer: true,
        // COMPAT(manager): additive task/presentation mode; retain absence handling through 2027-04-12.
        // A composed Manager host advertises its real provider readiness; crossing computers
        // remains withheld and is reported separately by `remoteSupported`.
        ...(this.managerHost
          ? { manager: { version: 1 as const, ...this.managerHost.support() } }
          : {}),
        // COMPAT(ambleChatWorkspaces): beta.3; a general chat needs a host-allocated directory,
        // which only a session that may write workspaces can request.
        ambleChatWorkspaces: session.allowsPermission("workspace.write"),
        ...this.appActionFeatures(session),
        ...this.appPreviewFeatures(session),
        // Amble capability flags (check-amble-host-features).
        ...nativeDevelopmentServerFeatures({
          session,
          connectedBuild: this.connectedBuild,
          nativeDevelopment: this.nativeDevelopment,
          nativePreview: this.nativePreview,
        }),
        usageResets: true,
        promptHistory: true,
        localModelSetup: true,
        localModelCatalog: true,
        localModelManaged: true,
        localModelRecommendation: true,
        providerConnectionSwitching: true,
        containerManagement: true,
        pluginAddonDownload: true,
        projectSkillCatalog: true,
        skillLibrary: true,
        crossHostAgentSafeSend: true,
        crossHostComputer: Boolean(this.workOnThisComputerBroker),
        multitaskUnlimitedConcurrency: true,
        notificationPreferences: true,
        // COMPAT(backgroundAlerts): attention events carry pushPlanned.
        backgroundAlerts: true,
        // Host setting: push timing follows the device used in the last two minutes.
        notifyActiveClientFirst: true,
        // The Bots/Bot capability flags. Without them clients treat this computer as "Update
        // Amble for Bots sync" and hide pets, specialists, connections and the rest.
        ...botsSessionFeatureFlags(session),
        ...remoteModelHostFeatures(this.providerSnapshotManager),
        ...implementedHostFeatures(),
        ...this.gitToolsFeatures(session),
        slackAgent: Boolean(this.slackAgent) && session.allowsPermission("daemon.manage"),
        slackPromptApp:
          Boolean(this.slackAgent?.setPromptApp) && session.allowsPermission("daemon.manage"),
        channelAgents: Boolean(this.channelAgent) && session.allowsPermission("daemon.manage"),
        channelRooms: Boolean(this.channelAgent) && session.allowsPermission("daemon.manage"),
        channelAgentAccessPolicy:
          Boolean(this.channelAgent) && session.allowsPermission("daemon.manage"),
        channelAgentTelegramTopics:
          Boolean(this.channelAgent) && session.allowsPermission("daemon.manage"),
        // COMPAT(channelAgentWebhookChannels): Nextcloud Talk and Synology Chat; retain through 2027-11-25.
        channelAgentWebhookChannels:
          Boolean(this.channelAgent) && session.allowsPermission("daemon.manage"),
        // COMPAT(channelAgentImessage): added in 0.2.10; retain through 2027-12-30.
        channelAgentImessage:
          Boolean(this.channelAgent) && session.allowsPermission("daemon.manage"),
        // COMPAT(a2aChannel): ADR-0136 owner-created A2A peers; retain through 2027-11-25.
        a2aChannel: Boolean(this.a2a) && session.allowsPermission("daemon.manage"),
        externalBots: Boolean(this.externalBots) && session.allowsPermission("daemon.manage"),
        ...this.pairedDeviceFeatures(session),
        // COMPAT(webPush): added in Amble 0.2.8; browsers subscribe with this key.
        ...this.webPushFeature(),
        // COMPAT(hostWakeGrant): added 2026-09-19. The host can issue a Wake-on-LAN
        // grant to a paired device. Remove the gate after 2027-03-19.
        hostWakeGrant: true,
        hostWakePolicy: true,
        // COMPAT(lockedHost): added 2026-09-20. Read-only host state for the opt-in
        // locked-host remote-session feature. Never writable from a paired client.
        ...this.readHostState("lockedHost", this.lockedHost),
        // COMPAT(webAccess): added 2026-09-21. Read-only host state for the
        // host-owned "disconnect from the web" relay control. Never writable from a client.
        ...this.readHostState("webAccess", this.webAccess),
        // COMPAT(computerUse): added 2026-11-04. Read-only host state for desktop control.
        ...this.readHostState("computerUse", this.computerUse),
        // COMPAT(computerControlStop, ADR-0401): added in Amble 0.2.3.
        ...(this.computerUse ? { computerControlStop: true } : {}),
        // COMPAT(agentPreviewActivity): added in Amble 0.2.10.
        ...(this.agentPreviewActivity ? { agentPreviewActivity: true } : {}),
        // COMPAT(computerDesktopPreview): added in Amble 0.2.6.
        ...(this.computerUse && this.streamEngineRegistry ? { computerDesktopPreview: true } : {}),
        // COMPAT(chatShell): added in Amble 0.2.7.
        chatShell: true,
        // COMPAT(scheduleContextFrom): added in Amble 0.2.7.
        scheduleContextFrom: true,
        // COMPAT(messageReactions, ADR-0361): added in Amble 0.2.3.
        ...(this.messageReactions ? { messageReactions: true } : {}),
        // COMPAT(agentFormDrafts): added in Amble 0.2.7.
        agentFormDrafts: true,
        // COMPAT(watchCalls): added in Amble 0.2.8.
        watchCalls: true,
        // COMPAT(agentMemory): added in v0.2.6, remove the gate after 2027-06-01.
        ...(this.hostMemory ? { agentMemory: true } : {}),
        // COMPAT(chatArtifacts): added in Amble 0.2.5.
        ...(this.chatArtifacts ? { chatArtifacts: true } : {}),
        // COMPAT(relayProtectedSecurity): added in v0.13.0, remove gate after 2027-04-21.
        relayProtectedSecurity: true,
        ...this.olderRelayDeviceFeatures(session),
        usageSetting: true,
        usageSources: true,
        // COMPAT(usageHistory): added in Amble 0.2.7; local transcript history tab.
        usageHistory: true,
        // COMPAT(usageHistoryAgents): added in Amble 0.2.8; usage history names the agent.
        usageHistoryAgents: true,
        // COMPAT(daemonToolsConfig): added in v0.18.2, remove gate after 2027-06-01.
        daemonToolsConfig: true,
        providerInstallation: true,
        providerInstallationInspection: true,
        // COMPAT(providerInstances): added in v0.23.0, remove gate after 2027-06-22.
        providerInstances: true,
        ownedSubscriptions: true,
        providerOptionControls: true,
        entityMetadata: true,
        diffSubscription: true,
        // COMPAT(permissionsManage): added in v0.2.7.
        permissionsManage: true,
        // COMPAT(desktopControl): added in v0.2.8.
        desktopControl: true,
        // COMPAT(diffReview): added in Amble 0.1.8, remove gate when the daemon floor includes it.
        diffReview: true,
        // COMPAT(checkoutComparisonBase): added in Amble 0.1.8, remove gate when the daemon floor includes it.
        checkoutComparisonBase: true,
        binaryChunkingV1: true,
        ...(this.frameCodecs.length > 0
          ? { frameCodecs: this.frameCodecs.map((codec) => codec.id) }
          : {}),
        agentRequestReceipts: true,
        workspaceRequestReceipts: true,
        creationLifecycle: true,
        // COMPAT(terminalCreateWithId): added in v0.23.0, remove gate after 2027-06-26.
        terminalCreateWithId: true,
        hubAgentRpc: true,
        // COMPAT(toolPolicyEvaluation): added in v0.21.0; remove gate after 2027-06-08.
        toolPolicyEvaluation: true,
        backgroundWorkspaces: true,
        // COMPAT(backgroundAgents): added in v0.15.0; remove gate after 2027-05-03.
        backgroundAgents: true,
        workspaceBaseBranch: true,
        // COMPAT(checkoutWorktreeList): added after v0.16.2, remove gate after 2027-11-19.
        checkoutWorktreeList: true,
        // COMPAT(checkoutRemoteOps): added in Amble 0.2.10, remove gate after 2027-06-30.
        checkoutRemoteOps: true,
        // COMPAT(worktreeRefActions): added after v0.16.2, remove gate after 2027-11-19.
        worktreeRefActions: true,
        // COMPAT(directorySync): added in v0.3.x, remove gate after 2027-02-12.
        directorySync: true,
        // COMPAT(workspaceLabels): added in v0.5.0, remove after 2027-08-14.
        ...(this.workspaceLabelService ? { workspaceLabels: true } : {}),
        // COMPAT(workspaceScriptExecutions): older hosts expose only the latest script status.
        workspaceScriptExecutions: Boolean(this.scriptRuntimeStore),
        ...(this.workspaceEnvironmentsHost ? { workspaceEnvironments: true } : {}),
        ...this.workspaceManagementFeatures(session),
        // COMPAT(peerCoordination): previous-release hosts advertise this switch; clients gate the
        // peer consent surface on it. Same single gate Session enforces (see peer/feature-gate.ts).
        ...(isPeerCoordinationEnabled({
          configEnabled:
            (this.daemonConfigStore.get().features as { peerCoordination?: boolean } | undefined)
              ?.peerCoordination === true,
        })
          ? { peerCoordination: true }
          : {}),
        // COMPAT(modelServerDiscovery): bounded, opt-in discovery of local model servers
        // (ModelDiscoverySession). Remove the gate after 2027-09-20.
        modelServerDiscovery: true,
        // COMPAT(amble-routing): added in v0.1.10, remove after 2027-05-01.
        // COMPAT(eventResponsibilities): advertised only with the workspace.event.responsibility.* handlers.
        eventResponsibilities: true,
        // COMPAT(eventWorkflows): reviewed workflow actions, composed by Session workflowPorts.
        eventWorkflows: true,
        harnessExperiments: !!this.harnessExperiments && session.allowsHarnessExperiments(),
        harnessExperimentSelection: !!this.harnessExperiments && session.allowsHarnessExperiments(),
        ambleRouting: !!this.ambleRouting && session.allowsAmbleRouting(),
        ambleRoutingChatSettings: !!this.ambleRouting && session.allowsAmbleRouting(),
        credentialPool: !!this.credentialPool && session.allowsCredentialPool(),
        // COMPAT(lyreWireNames): a v0.1.11 client reads `lyreRouting`; remove after 2027-05-16.
        lyreRouting: !!this.ambleRouting && session.allowsAmbleRouting(),
        // COMPAT(sidebarSync): old clients ignore this owner-only additive marker.
        ...(this.sidebarSync && session.allowsSidebarSync() ? { sidebarSync: true } : {}),
        ...(this.sidebarSync && session.allowsSidebarSyncLists() ? { sidebarSyncLists: true } : {}),
        // COMPAT(temporaryContainers): the host can create and manage throwaway sandbox containers.
        temporaryContainers: true,
        // COMPAT(containersPlugin): added in 0.2.10. Apps that know this flag show the Containers
        // plugin instead of their built-in page. The container requests stay for older apps.
        containersPlugin: true,
        // COMPAT(dangerousCommandPolicy): the owner can read and switch the dangerous-command
        // check from this computer's Settings; absent means no switch on older hosts.
        dangerousCommandPolicy: true,
        // COMPAT(sandboxTools): the owner can read and change sandboxed agent tools from Settings.
        sandboxTools: true,
        // COMPAT(toolApprovalRules): the owner can list, add and remove per-tool approval rules.
        toolApprovalRules: true,
        // COMPAT(agentProtections): the owner can read and switch what agents may do.
        agentProtections: true,
        // COMPAT(containerInventory): the host can list the machine's running Docker/Podman containers.
        containerInventory: true,
        // COMPAT(hostApps): the owner-facing stream-app picker can only browse hosts that list apps.
        ...(supportsHostApps() ? { hostApps: true } : {}),
        semanticSearch: Boolean(this.semanticSearch),
        semanticSearchHybrid: Boolean(this.semanticSearch),
        ...(this.orchestrationSkills
          ? {
              setupImport: true,
              setupImportTargets: true,
              // COMPAT(agentSetupImport): owner-only scan of other agents' folders.
              agentSetupImport: session.allowsOwnerAccountTransfer(),
            }
          : {}),
        configurationPreflight: true,
        cloudCheckpoints: session.allowsCloudCheckpoints(),
        // COMPAT(cloudCheckpointSafeReturn): retain through 2027-11-07.
        cloudCheckpointSafeReturn: session.allowsCloudCheckpointSafeReturn(),
        // COMPAT(cloudProjectSync): retain through 2027-11-07.
        cloudProjectSync: session.allowsCloudProjectSync(),
        // COMPAT(ambleAiRemoved): `ambleAi` and `managedAiScreeningConsent` are no longer advertised.
        // COMPAT: explicitly retire the optional notification destination for older clients.
        ntfyNotifications: false,
        taskBudgets: true,
        // COMPAT(siteLogins): saved site sign-ins list/forget.
        siteLogins: session.allowsOwnerAccountTransfer(),
        // COMPAT(checkoutVault): saved cards and delivery addresses list/forget.
        checkoutVault: session.allowsOwnerAccountTransfer(),
        // COMPAT(passwordManagers): owner-only password manager control (ADR-0127).
        passwordManagers: session.allowsOwnerAccountTransfer(),
        // COMPAT(apiKeys): owner-only API key setup (ADR-0425).
        apiKeys: session.allowsOwnerAccountTransfer(),
        // COMPAT(localFileImport): the host accepts local-only file imports.
        localFileImport: true,
        // COMPAT(markdownReportExport): Word and PDF export of a previewed report.
        markdownReportExport: true,
        // COMPAT(workspaceNotificationPreferences): the host filters push by per-workspace mutes.
        workspaceNotificationPreferences: true,
        // COMPAT(agentNotificationPreferences): the host filters push by per-agent mutes.
        agentNotificationPreferences: true,
        // COMPAT(mediaRelay): advertised only when a Cloudflare Calls gateway is reachable.
        ...(this.mediaRelay?.isConfigured() ? { mediaRelay: true } : {}),
        // COMPAT(connectedBuild): the host can sync a connected build into a workspace.
        ...(this.connectedBuild && session.allowsConnectedBuild() ? { connectedBuild: true } : {}),
        projectReview: true,
        agentEngineering: true,
        skillEffectiveness: true,
        crossHostToolAccess: true,
        integrationsContext: Boolean(this.integrationContext),
        // COMPAT(toolConnectionDiagnostics): advertised only when the agent manager can expose saved-connection launch and native MCP state.
        ...(this.toolDiagnosticsAvailable()
          ? { toolConnectionDiagnostics: true, nativeMcpHealth: true }
          : {}),
        // The chat code (`chatShare`, `chatShareHosted`) is retired: this host no longer
        // advertises it, so an older app that still offers it finds it unavailable.
        // COMPAT(workspaceShare): added 2026-11-28, remove after 2027-05-28.
        workspaceShare: this.offersWorkspaceShare(session),
        // COMPAT(teamMemberAccess): added 2026-12-09, remove after 2027-06-09.
        teamMemberAccess:
          Boolean(this.teamMemberOwner) && session.allowsPermission("access.manage"),
        // COMPAT(providerKeys): older hosts have no provider-key RPC.
        providerKeys: true,
        // COMPAT(providerCliAccounts): older hosts cannot create or verify CLI sign-in accounts.
        // The client shows Add account only for the providers listed in providerNativeAccounts.
        providerCliAccounts: true,
        providerClaudeAccounts: true,
        providerNativeAccounts: [...MANAGED_NATIVE_ACCOUNT_PROVIDERS],
        // COMPAT(providerContinuation): the host handles agent.provider.continue.request, so the
        // model picker offers other providers on a running chat and forks it there.
        providerContinuation: true,
        // COMPAT(providerInstallation): older hosts have no managed install RPC.
        ...(this.providerInstallation && session.allowsProviderInstallation()
          ? { providerInstallation: true, providerInstallConsent: true }
          : {}),
        // COMPAT(ownerAccountTransfer): older hosts cannot transfer an owner account.
        ...(this.ownerAccountTransfer && session.allowsOwnerAccountTransfer()
          ? { ownerAccountTransfer: true }
          : {}),
        // COMPAT(discoveryQuery): added in v0.20.x, remove gate after 2027-06-06.
        discoveryQuery: true,
        terminalCollection: true,
        // COMPAT(workspaceSetupRun): added in v0.7.3, remove gate after 2027-09-02.
        workspaceSetupRun: true,
        workspaceSetupObservation: true,
        workspaceSortTimes: true,
        // COMPAT(providersSnapshot): keep optional until all clients rely on snapshot flow.
        providersSnapshot: true,
        sharedPendingQueue: true,
        sharedPendingQueueMerge: true,
        // COMPAT(sharedPendingQueueReorder): added in v0.2.5, remove gate after 2027-06-01.
        sharedPendingQueueReorder: true,
        // COMPAT(sharedPendingQueueAttachments): remove after 2027-09-21 once the supported host
        // floor stages queued attachments.
        sharedPendingQueueAttachments: this.sharedQueueStaging.available,
        sharedPendingQueueFileTokens: true,
        sharedPendingQueueEdit: true,
        sharedPendingQueueComposerEdit: true,
        workspaceShareViewOnly: true,
        sharedPendingQueueSend: true,
        // COMPAT(sharedPendingQueueImages): remove after 2027-09-21.
        sharedPendingQueueImages: this.sharedQueueStaging.imagesAvailable,
        // COMPAT(providersSnapshotCwd): added in v0.3.2, remove gate after 2027-02-10.
        providersSnapshotCwd: true,
        // COMPAT(checkoutForgeSetAutoMerge): added in v0.2.0-beta.1. Remove the
        // feature gate and legacy fallback after 2027-01-17 once the supported
        // daemon floor is >= v0.2.0.
        checkoutForgeSetAutoMerge: true,
        // COMPAT(checkoutGithubSetAutoMerge): added in v0.1.75 and retained as
        // the fallback for checkoutForgeSetAutoMerge. Stop advertising it after
        // 2027-01-17 once supported floors are >= v0.2.0.
        checkoutGithubSetAutoMerge: true,
        // COMPAT(githubCheckDetails): added in v0.1.92 and retained as the
        // fallback for forgeCheckDetails. Stop advertising it after 2027-01-17
        // once supported floors are >= v0.2.0.
        githubCheckDetails: true,
        // COMPAT(forgeCheckDetails): added in v0.2.0-beta.1. Remove the feature
        // gate and legacy fallback after 2027-01-17 once the supported daemon
        // floor is >= v0.2.0.
        forgeCheckDetails: true,
        // COMPAT(forgeSearch): added in v0.2.0-beta.1. Remove the feature gate
        // and legacy fallback after 2027-01-17 once the supported daemon floor
        // is >= v0.2.0.
        forgeSearch: true,
        // COMPAT(daemonStatusRpc): added in v0.1.76, remove gate after 2026-11-18.
        ...(this.advertiseDaemonStatusRpc ? { daemonStatusRpc: true } : {}),
        // COMPAT(daemonConfigReload): added in v0.4.0, remove gate after 2027-02-14.
        daemonConfigReload: true,
        // COMPAT(tailscale): added in v0.16.0, remove after 2027-05-25 once daemon floor >= v0.16.0.
        ...(this.advertiseDaemonStatusRpc && this.daemonRuntimeConfig?.setTailscaleEnabled
          ? { tailscale: true }
          : {}),
        // COMPAT(connectedClients): added in v0.19.0, remove gate after 2027-06-01.
        connectedClients: true,
        // COMPAT(speechSettings): added in v0.12.0, remove gate after 2027-04-18.
        speechSettings: true,
        speechSynthesize: true,
        watchLiveRuntime: true,
        botLiveVoice: true,
        carPlayVoiceControls: true,
        carPlayVoiceApprovals: true,
        // COMPAT(relayConfig): added in v0.2.6, remove gate after 2027-01-31.
        ...(this.advertiseRelayConfig ? { relayConfig: true } : {}),
        // COMPAT(relayControls): added in v0.2.10, remove gate after 2027-06-30.
        ...(this.advertiseDaemonStatusRpc &&
        this.advertiseRelayConfig &&
        this.daemonRuntimeConfig?.relayControl
          ? { relayControls: true }
          : {}),
        // COMPAT(pushTokenRevocation): added in v0.3.2, remove gate after 2027-02-10.
        pushTokenRevocation: true,
        // COMPAT(pushNotificationPreferences): added in v0.18.0, remove gate after 2027-06-01.
        pushNotificationPreferences: true,
        // COMPAT(pushNotificationHidePreviews): added in 0.2.10, remove gate after 2027-06-30.
        pushNotificationHidePreviews: true,
        // COMPAT(pushAppBadge): added in v0.2.3, remove gate after 2027-05-28.
        pushAppBadge: true,
        // Amble 0.2.7: a push can carry the phone's picked notification sound.
        pushNotificationSound: true,
        // COMPAT(plugins): added in v0.3.0, remove gate after 2027-08-07.
        plugins: true,
        pluginManagement: true,
        // COMPAT(pluginKinds): added in v0.2.0, remove gate after 2027-10-26. The plugin list
        // already carries `kinds` and `category`; this lets clients show the add-on catalog.
        pluginKinds: true,
        // COMPAT(pluginRequired): added in v0.20.4, remove gate after 2027-06-09.
        pluginRequired: true,
        pluginGitManagement: true,
        pluginSourceInstallation: true,
        pluginSourceUpdates: true,
        pluginInstallPreview: true,
        pluginTrustedUpdates: true,
        // COMPAT(pluginSwitchRestored): added in v0.2.5, remove gate after 2027-06-07.
        pluginGlobalSwitch: true,
        // COMPAT(pluginConnectedAccounts): added in v0.2.5, remove gate after 2027-06-07.
        pluginConnectedAccounts: true,
        // COMPAT(pluginRegistry): added in v0.16.0, remove gate after 2027-05-15.
        pluginRegistry: true,
        // COMPAT(pluginRegistryScorecards): added in v0.18.2, remove gate after 2027-06-01.
        pluginRegistryScorecards: true,
        // COMPAT(pluginInstallDisabled): added in v0.2.7, remove gate after 2027-12-17.
        pluginInstallDisabled: true,
        pluginLogs: true,
        // COMPAT(pluginThemes): added in v0.5.0, remove gate after 2027-08-20.
        pluginThemes: true,
        pluginSettings: true,
        pluginTimelineItems: true,
        // COMPAT(pluginSubscriptions): added in v0.15.0, remove gate after 2027-05-02.
        pluginSubscriptions: true,
        // COMPAT(pluginNotifications): added in v0.18.0, remove gate after 2027-06-01.
        pluginNotifications: true,
        // COMPAT(tunnelProviders): added in v0.18.0, remove gate after 2027-06-01.
        ...(this.tunnelManager ? { tunnelProviders: true } : {}),
        // COMPAT(workspaceScriptTunnels): added in v0.19.0, remove gate after 2027-06-01.
        ...(this.tunnelManager ? { workspaceScriptTunnels: true } : {}),
        // COMPAT(mcpServer): added in v0.21.4, remove gate after 2027-06-14.
        ...(this.mcpServer ? { mcpServer: true } : {}),
        // COMPAT(mcpServerOAuth): added in v0.21.4, remove gate after 2027-06-14.
        ...(this.mcpServer ? { mcpServerOAuth: true } : {}),
        // COMPAT(usageReportUpdates): added in v0.18.2, remove gate after 2027-05-27.
        usageReportUpdates: true,
        // COMPAT(sidebarStatsAndGitHistory): added in 0.2.7, remove gate after 2027-07-01.
        sidebarStatsAndGitHistory: true,
        // COMPAT(usageReportStreaming): beta.118; gate new events through 2027-04-30.
        // Clients ask for reports one source at a time only when the host says it sends them.
        usageReportStreaming: true,
        // COMPAT(skillManagement): added in v0.4.0, remove gate after 2027-08-16.
        skillManagement: true,
        // COMPAT(idleRuntimeCleanupSetting): added in v0.13.0, remove gate after 2027-04-26.
        idleRuntimeCleanupSetting: true,
        resumeOnStartupSetting: true,
        keepAgentsThroughRestartSetting: process.platform !== "win32",
        // COMPAT(metadataGenerationInstructions): added in v0.18.0, remove gate after 2027-06-01.
        metadataGenerationInstructions: true,
        // COMPAT(terminalRestoreModes): added in v0.1.81, remove gate after 2026-11-23.
        "terminal-restore-modes": true,
        // COMPAT(terminalInputModeReplay): added in v0.2.6, remove gate after 2027-02-02.
        "terminal-input-mode-replay": true,
        // COMPAT(terminalSizeOwnership): added in v0.2.6, remove gate after 2027-02-02.
        "terminal-size-ownership": true,
        // COMPAT(terminalPaletteOwnership): added in v0.18.0, remove gate after 2027-06-01.
        "terminal-palette-ownership": true,
        // COMPAT(terminalGraphemeWidths): added in v0.15.0, remove gate after 2027-05-01.
        "terminal-grapheme-widths": true,
        workspaceTerminals: true,
        // COMPAT(rewind): added in v0.1.X, drop the gate when floor >= v0.1.X.
        rewind: true,
        // COMPAT(timelineRewindOperations): added in v0.18.0, remove gate after 2027-05-25.
        timelineRewindOperations: true,
        // COMPAT(providerSwitching): added in v0.18.0, remove gate after 2027-05-25.
        providerSwitching: true,
        // COMPAT(agentTimelinePromptIndex): added in v0.2.X, drop the gate when floor >= v0.2.X.
        agentTimelinePromptIndex: true,
        // COMPAT(agentHistorySearch): added in v0.3.0, remove gate after 2027-02-07.
        agentHistorySearch: true,
        // COMPAT(transcriptSearch): added in v0.2.10, remove gate after 2027-06-29.
        transcriptSearch: true,
        // COMPAT(checkoutRefresh): added in v0.1.86, remove gate after 2026-11-29.
        checkoutRefresh: true,
        // COMPAT(filesSearch): added in v0.8.1, remove gate after 2027-03-16. The host serves
        // `files.search.request`; `amble files find/grep` and Explorer content search gate on this.
        filesSearch: true,
        // `checkout.file_status.subscribe.request` is dispatched; the file-git-status client gates on it.
        checkoutFileStatus: true,
        // Exact scheduled-run cancellation; older or unattributed callers get no cancel RPC.
        scheduleRunCancellation: session.allowsScheduleRunCancellation(),
        // COMPAT(uploadDownload): the host issues download tokens for files in its uploads root.
        uploadDownload: true,
        // COMPAT(backgroundProcesses): added in v0.1.x, remove gate after 2027-05-03. Served by
        // BackgroundProcessSession (`agent.background_processes.*`).
        backgroundProcesses: true,
        // COMPAT(skillCatalog): added in v0.9.7-beta.19, remove after 2027-03-22. Served by
        // `agent.skills.catalog.*`.
        skillCatalog: true,
        // COMPAT(providerKeyOrder): older hosts keep registration-order failover. AgentManager
        // applies the saved key order and membership labels (`getAutomaticKeyOrder/Selection`).
        providerKeyOrder: true,
        providerKeySelection: true,
        // COMPAT(integrationsConnections): added in v0.9.7; remove gate after 2027-03-20. Served by
        // HostSettingsSession (`integrations.connection.*`).
        integrationsConnections: true,
        // COMPAT(multitaskDispatch): the worker limit is enforced by the task-queue runtime.
        multitaskDispatch: true,
        // COMPAT(agentReasoningSummary): `reasoningSummary` on create and send reaches the run
        // options (the Codex adapter reads it). Remove after 2027-06-01.
        agentReasoningSummary: true,
        // COMPAT(sharedAgentProfilesCas): reviewed profile import with revision compare-and-set
        // (`sharedAgentProfilesImport` on `set_daemon_config_request`). Remove after 2027-06-01.
        sharedAgentProfilesCas: true,
        // COMPAT(multitaskModelSelection): added 2026-10-28; retain until 2027-04-28. Honoured
        // through `orchestration.autoSelectModels`.
        multitaskModelSelection: true,
        // COMPAT(pluginAddons): added in v0.2.0, remove gate after 2027-10-31. The plugin list
        // carries `category`.
        pluginAddons: true,
        // COMPAT(storePublishActions): curated fastlane action registry
        // (`publish.store.actions.list.request`). Remove after 2027-03-18.
        storePublishActions: true,
        // COMPAT(storePublishWeb): the host serves `publish.web.*` (detect, install, token,
        // deploy). Remove after 2027-09-20.
        storePublishWeb: true,
        // COMPAT(storePublish): the host plans and runs store releases
        // (`publish.store.*`). Remove after 2027-09-17.
        storePublish: true,
        // COMPAT(storePublishStaticInspection): inspection is read-only unless the request
        // carries `allowProjectCode`. Keep through 2027-04-03.
        storePublishStaticInspection: true,
        // COMPAT(storePublishConfigConsent): executable project config runs only after
        // Owner consent keyed to its content hash (ADR-0051). Remove after 2027-11-25.
        storePublishConfigConsent: true,
        // COMPAT(storePublishDesktopOptions): `publish.desktop.run` honours targets, signing
        // and destination. Remove after 2027-09-20.
        storePublishDesktopOptions: true,
        // COMPAT(publishSetupAssistant): `get_publish_setup` and `change_publish_setup`.
        // Remove after 2027-06-09.
        publishSetupAssistant: true,
        // COMPAT(storePublishOwnerScripts): only Owner-saved publish scripts run (ADR-0324).
        storePublishOwnerScripts: true,
        // COMPAT(storePublishWebExtraProviders): Cloudflare, Fly.io and Surge.
        storePublishWebExtraProviders: true,
        // COMPAT(storePublishPhoneApp): Put on my phone.
        storePublishPhoneApp: true,
        // COMPAT(storePublishWebConnections): `publish.web.run` accepts `useCliConnection`
        // only when the session may publish with workspace access and terminals exist, the
        // same gate the handler enforces. Remove after 2027-09-20.
        storePublishWebConnections:
          this.terminalManager !== null &&
          session.allowsAppAction("publish") &&
          session.allowsPermission("workspace.read") &&
          session.allowsPermission("workspace.write"),
        // COMPAT(workspaceMultiplicity): added in v0.1.97, drop the gate when floor >= v0.1.97
        workspaceMultiplicity: true,
        // COMPAT(projectRemove): added in v0.1.97, drop the gate when floor >= v0.1.97.
        projectRemove: true,
        // COMPAT(projectAdd): added in v0.1.97, drop the gate when floor >= v0.1.97.
        projectAdd: true,
        // COMPAT(projectList): added in v0.2.4, drop the gate when floor >= v0.2.4.
        projectList: true,
        // COMPAT(projectSuggestions): added in v0.14.1, remove gate after 2027-05-01.
        projectSuggestions: true,
        // COMPAT(worktreeRestore): keep through 2027-01-11 for clients older than v0.1.105.
        worktreeRestore: true,
        // COMPAT(workspaceRecovery): added in v0.1.105, remove after 2027-01-11 once daemon floor >= v0.1.105.
        workspaceRecovery: true,
        // COMPAT(workspaceArchiveUndo): added in v0.15.3, remove gate after 2027-05-06.
        workspaceArchiveUndo: true,
        // COMPAT(workspaceArchiveList): added in v0.21.0, remove gate after 2027-06-07.
        workspaceArchiveList: true,
        // COMPAT(archiveHeads): added in v0.21.3, remove gate after 2027-06-13.
        archiveHeads: true,
        // COMPAT(archivedAgentsFilter): added in v0.21.0, remove gate after 2027-06-08.
        archivedAgentsFilter: true,
        // COMPAT(workspaceFileEditing): added in v0.2.0, remove after 2027-01-18 once daemon floor >= v0.2.0.
        workspaceFileEditing: true,
        // COMPAT(fileByteWrites): added in v0.13.0, remove gate after 2027-04-20.
        fileByteWrites: true,
        connectedCliAgents: true,
        // COMPAT(mcpServers): the host applies its mcp.servers registry to agent launches.
        mcpServers: true,
        // COMPAT(mcpOauth): ADR-0150; remove after 2027-11-17.
        mcpOauth: Boolean(this.mcpOauth),
        // COMPAT(connectors): ADR-0161; remove after 2027-11-25.
        connectors: Boolean(this.connectors),
        connectorAgentApps: Boolean(this.connectors), // COMPAT(connectorAgentApps): ADR-0333
        connectorTools: Boolean(this.connectors), // COMPAT(connectorTools): ADR-0334
        connectorOauthOptions: Boolean(this.connectors), // COMPAT(connectorOauthOptions)
        connectorAgentAvailability: Boolean(this.connectors), // COMPAT(connectorAgentAvailability)
        connectorMultiAccount: Boolean(this.connectors), // COMPAT(connectorMultiAccount)
        mcpAppsReadOnly: true,
        serviceConnections: true,
        // COMPAT(connectionsIncluded): added in 0.2.6, remove the gate fallback after 2027-12-16.
        connectionsIncluded: this.agentManager?.connectionsIncluded?.() !== false,
        cliToolDiscovery: Boolean(this.connectedCliAgents),
        workspaceSpreadsheetEditing: true,
        workspaceFileCheckpoints: true,
        fileDownloadTransport: true,
        fileMediaTransport: true,
        fileTransfer: true,
        videoThumbnails: supportsVideoThumbnails(),
        // COMPAT(providerUsageList): added in v0.1.98, drop the gate when daemon floor >= v0.1.98.
        providerUsageList: true,
        // COMPAT(agentDetach): added in v0.1.98, remove gate after 2026-12-19 once daemon floor >= v0.1.98.
        agentDetach: true,
        // COMPAT(agentThinkingUpdate): added in v0.2.4, remove gate after 2027-01-28.
        agentThinkingUpdate: true,
        // COMPAT(daemonDiagnostics): added in v0.1.100, remove gate after 2026-12-25 once daemon floor >= v0.1.100.
        daemonDiagnostics: true,
        // COMPAT(daemonSelfUpdate): added in v0.1.93, remove gate after 2026-12-13.
        // Desktop-managed hosts update through the Amble Desktop app that launched them.
        daemonSelfUpdate:
          this.daemonRuntimeConfig?.desktopManaged !== true ||
          resolveDesktopUpdateBridgeClient() !== null,
        // COMPAT(terminalsSurviveRestart): added in v0.12.0, remove gate after 2027-04-21.
        terminalsSurviveRestart: true,
        // COMPAT(agentForkContext): added in v0.1.102, remove gate after 2026-12-28.
        agentForkContext: true,
        // COMPAT(agentForkContextCursor): added in v0.1.108, remove gate after 2027-01-14.
        agentForkContextCursor: true,
        // COMPAT(providerSubagents): added in v0.1.107, remove gate after 2027-01-12.
        providerSubagents: true,
        // COMPAT(agentBackgroundWork): added after v0.11.0-beta.5, remove gate after 2027-04-06.
        agentBackgroundWork: true,
        // COMPAT(agentBackgroundWorkStop): added after v0.15.0, remove after 2027-05-03.
        agentBackgroundWorkStop: true,
        // COMPAT(projectedSubagentTimeline): added after v0.8.0, remove gates after 2027-03-14; retain advertisement.
        projectedSubagentTimeline: true,
        wholeTurnTimeline: true,
        // COMPAT(providerSubagentNesting): added in v0.7, remove gate after 2027-03-04.
        providerSubagentNesting: true,
        // COMPAT(workspacePinning): added in v0.1.107, remove gate after 2027-01-12.
        workspacePinning: true,
        // COMPAT(workspaceMarkUnread): added in v0.5.0, remove after 2027-08-20.
        workspaceMarkUnread: true,
        // COMPAT(agentMarkUnread): added in 0.2.7, remove after 2027-12-17.
        agentMarkUnread: true,
        // COMPAT(hubRelationship): added in v0.1.X, drop the gate when floor >= v0.1.X.
        hubRelationship: true,
        // COMPAT(projectGithubClone): added in v0.1.108, remove gate after 2027-01-15.
        projectGithubClone: true,
        // COMPAT(workspaceGithubRepositorySearch): added in v0.1.108, remove gate after 2027-01-15.
        workspaceGithubRepositorySearch: true,
        // COMPAT(projectCreateDirectory): added in v0.1.108, remove gate after 2027-01-15.
        projectCreateDirectory: true,
        // COMPAT(commitsList): added in v0.1.110, remove gate after 2027-01-16.
        commitsList: true,
        // COMPAT(commitBaseClassification): added in v0.2.0, remove gate after 2027-01-23.
        commitBaseClassification: true,
        // COMPAT(providerRemoval): added in v0.1.105, drop the gate when floor >= v0.1.105.
        providerRemoval: true,
        hopliteProvider: this.providerSnapshotManager.supportsConfigRequiredProvider("hoplite"),
        // COMPAT(fxProvider): added after v0.15.3, remove after 2027-05-09 once host floor includes the bundled adapter.
        fxProvider: this.providerSnapshotManager.supportsConfigRequiredProvider("fx"),
        // COMPAT(gooseProvider): added in v0.17.0, remove after 2027-05-20 once host floor includes the bundled adapter.
        gooseProvider: this.providerSnapshotManager.supportsConfigRequiredProvider("goose"),
        // COMPAT(hermesProvider): added in v0.17.4, remove after 2027-05-23 once host floor includes the bundled adapter.
        hermesProvider: this.providerSnapshotManager.supportsConfigRequiredProvider("hermes"),
        // COMPAT(importSessionWorkspaceTarget): added in v0.1.110, remove gate after 2027-01-16.
        importSessionWorkspaceTarget: true,
        // COMPAT(importSessionSearch): added in v0.7.3, remove gate after 2027-03-02.
        importSessionSearch: true,
        // COMPAT(automaticSessionImport): added in 0.9.7-beta.76, remove gate after 2027-04-01.
        // Import requests honour `preserveArchived` (provider-wide scan, archived dedupe, idle release).
        automaticSessionImport: true,
        // COMPAT(forgeProviders): added in v0.2.0-beta.1. Drop the gate after
        // 2027-01-17 once the supported daemon floor is >= v0.2.0.
        forgeProviders: true,
        // COMPAT(selectiveAgentTimeline): added in v0.1.106, remove after 2027-01-12.
        selectiveAgentTimeline: true,
        // COMPAT(timelineFreshnessCheck): added after v0.15.3, remove after 2027-05-09.
        timelineFreshnessCheck: true,
        explicitEventSubscriptions: true,
        // COMPAT(canonicalSubmittedPrompts): added in v0.2.6, remove gate after 2027-01-30.
        canonicalSubmittedPrompts: true,
        agentMessageProvenance: true,
        sideQuestions: true,
        suggestedReplies: true,
        draftGuesses: true,
        promptSuggestions: true,
        screenAsk: true,
        screenAskFollowUp: true,
        screenAskEffort: true,
        agentMessageBatching: true,
        // COMPAT(agentActiveTurnBehaviors): added in v0.17.2, remove gate after 2027-05-22.
        agentActiveTurnBehaviors: true,
        // COMPAT(nonAgentMessageQueue): added in v0.18.2, remove gate after 2027-06-01.
        nonAgentMessageQueue: true,
        // COMPAT(agentMessageQueue): added in v0.18.2, remove gate after 2027-06-01.
        agentMessageQueue: true,
        // COMPAT(queuedMessageDetails): added in Amble 0.2.5, remove gate after 2027-12-01.
        queuedMessageDetails: true,
        // COMPAT(agentQueueReorder): added in Amble 0.2.6, remove gate after 2027-12-01.
        agentQueueReorder: true,
        // COMPAT(savedBusyDefault): added in Amble 0.2.9, remove gate after 2027-12-01.
        savedBusyDefault: true,
        // COMPAT(stableProjectIdentity): added in v0.1.109, remove gate after 2027-01-15.
        stableProjectIdentity: true,
        // COMPAT(workspaceScriptManagement): added in v0.1.105, remove gate after 2027-01-10.
        workspaceScriptManagement: true,
        // COMPAT(projectCustomIcon): added in v0.2.0, remove after 2027-01-20.
        projectCustomIcon: true,
        // COMPAT(fsEntryOps): added in v0.3.0, remove gate after 2027-02-08.
        fsEntryOps: true,
        // COMPAT(languageServices): added in v0.2.10; editor language features.
        languageServices: true,
        // COMPAT(fsEntryDuplicate): added in v0.3.0, remove gate after 2027-02-09.
        fsEntryDuplicate: true,
        // COMPAT(checkoutDiscardChanges): added in v0.3.0, remove gate after 2027-02-08.
        checkoutDiscardChanges: true,
        checkoutDiffAll: true,
        // COMPAT(agentProfiles): added in v0.3.2, remove gate after 2027-02-11.
        agentProfiles: true,
        // COMPAT(agentConfigApply): added in v0.3.2, remove gate after 2027-02-11.
        agentConfigApply: true,
        // COMPAT(networkTunnel): added in v0.17.6, remove gate after 2027-05-26.
        networkTunnel: true,
        // COMPAT(routedNetworkTunnel): added in v0.18.3, remove gate after 2027-06-01.
        routedNetworkTunnel: true,
        // COMPAT(providerShownModels): added in v0.18.1, remove gate after 2027-05-28.
        providerShownModels: true,
        // COMPAT(uploadedImageAttachments): added in v0.18.2, remove gate after 2027-06-01.
        uploadedImageAttachments: true,
        ...managerFeatures(this.managerHost, this.managerPeerHost),
        // COMPAT(daemonPasswordManagement): added in v0.19.x, remove gate after 2027-06-15.
        daemonPasswordManagement: true,
        // COMPAT(projectlessWorkspaces): added in v0.22.0, remove gate after 2027-06-10.
        projectlessWorkspaces: true,
        // COMPAT(workspaceArchiveWarnings): added in v0.22.0, remove gate after 2027-06-15.
        workspaceArchiveWarnings: true,
        // COMPAT(unarchiveAgent): added in v0.23.0, remove gate after 2027-06-16.
        unarchiveAgent: true,
        // COMPAT(providerSubagentArchive): added in v0.23.0, remove gate after 2027-06-16.
        providerSubagentArchive: true,
      },
    });
  }

  private createServerInfoMessage(
    connection: SessionConnection,
    ws: WebSocketLike,
  ): WSOutboundMessage {
    const session = connection.session;
    const payload = this.buildServerInfoStatusPayload(connection);
    const serialized = JSON.stringify(payload);
    // This reply reaches one socket. A client's other sockets (a reconnect probe shares its session)
    // were told nothing, so a change must not be recorded as already announced to them.
    const others = (this.sessions.get(ws)?.sockets.size ?? 1) > 1;
    if (others && this.lastBroadcastServerInfo.get(session) !== serialized) {
      this.lastBroadcastServerInfo.delete(session);
    } else {
      // What a client was last told must include hello/resume, or a later revert to an
      // earlier broadcast would be dropped as a duplicate.
      this.lastBroadcastServerInfo.set(session, serialized);
    }
    return {
      type: "session",
      message: { type: "status", payload },
    };
  }

  private createDaemonConfigChangedMessage(config: MutableDaemonConfig): WSOutboundMessage {
    return wrapSessionMessage({
      type: "status",
      payload: {
        status: "daemon_config_changed",
        config: toWireDaemonConfig(config),
      },
    });
  }

  // COMPAT(serverInfoDedupe): added 2026-10-29. Every config patch re-announced a full
  // server_info even when nothing it carries changed, and each client re-read host state in
  // response. A broadcast whose content equals the previous one sent to the same session is
  // dropped; the initial server_info and any content change are still sent, so clients that
  // rely on the announcement see every change. Remove once clients no longer re-read on it.
  private readonly lastBroadcastServerInfo = new WeakMap<Session, string>();

  private broadcastServerInfoUpdate(): void {
    for (const connection of new Set(this.sessions.values())) {
      if (
        ![...connection.sockets].some((socket) =>
          connection.session.wantsSourceEvent(socket, "status.server_info"),
        )
      )
        continue;
      const payload = this.buildServerInfoStatusPayload(connection);
      const serialized = JSON.stringify(payload);
      if (this.lastBroadcastServerInfo.get(connection.session) === serialized) continue;
      this.lastBroadcastServerInfo.set(connection.session, serialized);
      connection.session.publish({ type: "status", payload });
    }
  }

  private async handleSessionSetDaemonPassword(
    connection: SessionConnection,
    input: { password: string | null; currentPassword?: string },
  ): Promise<{ passwordConfigured: boolean; disconnectedSessionCount: number }> {
    const result = await this.passwordStore.setPassword({
      password: input.password,
      currentPassword: input.currentPassword,
      isLocalCredential: connection.authMethod === "local_credential",
      signedInWithPassword: endsOnPasswordRemoval(connection.authMethod),
    });
    if (!result.changed) {
      return {
        passwordConfigured: result.passwordConfigured,
        disconnectedSessionCount: 0,
      };
    }
    if (result.passwordConfigured) {
      const disconnectedSessionCount = await this.evictSessionsAfterPasswordChange({
        exceptSessionId: connection.session.getSessionId(),
        closeReason: result.previousConfigured ? "Incorrect password" : "Password required",
      });
      return {
        passwordConfigured: true,
        disconnectedSessionCount,
      };
    }
    // Amble: unlike Paseo, no password means no network access, so removal signs clients out.
    const disconnectedSessionCount = await this.evictSessionsAfterPasswordChange({
      exceptSessionId: connection.session.getSessionId(),
      closeReason: "Password required",
      removed: true,
    });
    if (endsOnPasswordRemoval(connection.authMethod)) {
      // After this turn, so the caller still receives the reply to its own request.
      setImmediate(() => {
        void this.evictConnectionAfterPasswordChange(connection, "Password required");
      });
    }
    return {
      passwordConfigured: false,
      disconnectedSessionCount,
    };
  }

  private bindPasswordReloadListener(): () => void {
    return this.passwordStore.onChange((event) => {
      if (event.source !== "reload") return;
      if (event.configured) {
        void this.evictSessionsAfterPasswordChange({
          closeReason: event.previousConfigured ? "Incorrect password" : "Password required",
        });
      } else {
        void this.evictSessionsAfterPasswordChange({
          closeReason: "Password required",
          removed: true,
        });
      }
    });
  }

  public async evictSessionsAfterPasswordChange(options: {
    exceptSessionId?: string;
    closeReason: "Password required" | "Incorrect password";
    removed?: boolean;
  }): Promise<number> {
    this.evictPendingNonLocalConnections(options.closeReason, options.removed);

    const uniqueConnections = new Set<SessionConnection>([
      ...this.sessions.values(),
      ...this.externalSessionsByKey.values(),
    ]);

    const evictedConnections = [...uniqueConnections].filter(
      (connection) =>
        !this.shouldPreserveSessionOnPasswordChange(connection, options.exceptSessionId) &&
        (!options.removed || endsOnPasswordRemoval(connection.authMethod)),
    );

    for (const connection of evictedConnections) {
      await this.evictConnectionAfterPasswordChange(connection, options.closeReason);
    }

    this.broadcastCapabilitiesUpdate();
    this.connectedClientsNotifier.notify();
    return evictedConnections.length;
  }

  private evictPendingNonLocalConnections(
    closeReason: "Password required" | "Incorrect password",
    removed = false,
  ): void {
    // Drop in-flight non-local handshakes so they cannot race past the password change.
    for (const [ws, pending] of Array.from(this.pendingConnections.entries())) {
      if (
        (pending.admission && survivesPasswordChange(pending.admission.authMethod ?? "paired")) ||
        (removed &&
          pendingSurvivesPasswordRemoval({
            authMethod: pending.admission?.authMethod,
            admitted: pending.admission !== null,
            transport: pending.identity.transport,
            remoteAddress: pending.identity.remoteAddress,
          })) ||
        this.pluginSocketIds.has(ws)
      ) {
        continue;
      }
      this.clearPendingConnection(ws);
      this.socketIdentities.delete(ws);
      this.applicationSocketLease.release(ws);
      try {
        ws.close(WS_CLOSE_DAEMON_AUTH_FAILED, closeReason);
      } catch {
        // ignore close errors on already-closing sockets
      }
    }
  }

  private shouldPreserveSessionOnPasswordChange(
    connection: SessionConnection,
    exceptSessionId: string | undefined,
  ): boolean {
    return (
      connection.session.getSessionId() === exceptSessionId ||
      survivesPasswordChange(connection.authMethod) ||
      connection.lifecycle === "ephemeral-plugin"
    );
  }

  private isSourceOnRelay(source: object | undefined): boolean {
    return (
      source !== undefined &&
      this.socketIdentities.get(source as WebSocketLike)?.transport === "relay"
    );
  }

  /** A session that also has a direct socket keeps working without the relay. */
  private dependsOnRelay(connection: SessionConnection): boolean {
    if (connection.sockets.size === 0) return connection.lastIdentity?.transport === "relay";
    return [...connection.sockets].every((socket) => this.isSourceOnRelay(socket));
  }

  private relaySessionConnections(): SessionConnection[] {
    const connections = new Set<SessionConnection>([
      ...this.sessions.values(),
      ...this.externalSessionsByKey.values(),
    ]);
    return [...connections].filter(
      (connection) =>
        connection.lifecycle !== "ephemeral-plugin" && this.dependsOnRelay(connection),
    );
  }

  /** Clients the host would disconnect by leaving its relay, without those in reconnect grace. */
  public countRelayClients(): number {
    return this.relaySessionConnections().filter((connection) => connection.sockets.size > 0)
      .length;
  }

  /**
   * Ends every session that needs the relay, including those waiting for a client to reconnect.
   * Sockets close before this returns. Accounts and device sign-ins are untouched.
   */
  public disconnectRelayClients(): void {
    for (const connection of this.relaySessionConnections()) {
      void this.evictConnection(connection, {
        // "Service restart": the client's access still stands, so it keeps its sign-in.
        closeCode: 1012,
        closeReason: "Relay disconnected",
        hostLinkReason: "host_offline",
        logMessage: "Session ended because the host left its relay",
      }).catch((error) => {
        this.logger.warn({ err: error }, "Failed to end a relay session");
      });
    }
    this.broadcastCapabilitiesUpdate();
    this.connectedClientsNotifier.notify();
  }

  private evictConnectionAfterPasswordChange(
    connection: SessionConnection,
    closeReason: "Password required" | "Incorrect password",
  ): Promise<void> {
    return this.evictConnection(connection, {
      closeCode: WS_CLOSE_DAEMON_AUTH_FAILED,
      closeReason,
      hostLinkReason: "permission_denied",
      logMessage: "Session evicted after daemon password change",
    });
  }

  private async evictConnection(
    connection: SessionConnection,
    options: {
      closeCode: number;
      closeReason: string;
      hostLinkReason: "host_offline" | "permission_denied";
      logMessage: string;
    },
  ): Promise<void> {
    if (connection.lifecycle === "reconnectable") {
      if (connection.externalDisconnectCleanupTimeout) {
        clearTimeout(connection.externalDisconnectCleanupTimeout);
        connection.externalDisconnectCleanupTimeout = null;
      }
      if (this.externalSessionsByKey.get(connection.sessionKey) === connection) {
        this.externalSessionsByKey.delete(connection.sessionKey);
      }
    }
    for (const socket of Array.from(connection.sockets)) {
      this.hostLinks.get(socket)?.close(options.hostLinkReason);
      this.hostLinks.delete(socket);
      this.sessions.delete(socket);
      this.socketIdentities.delete(socket);
      this.applicationSocketLease.release(socket);
      try {
        socket.close(options.closeCode, options.closeReason);
      } catch {
        // ignore close errors
      }
    }
    this.networkTunnel.revokeSession(connection.session.getSessionId());
    await this.cleanupConnection(connection, options.logMessage);
  }

  private broadcastCapabilitiesUpdate(): void {
    this.broadcastServerInfoUpdate();
  }

  private broadcastDaemonConfigChanged(config: MutableDaemonConfig): void {
    this.broadcast(this.createDaemonConfigChangedMessage(config));
  }

  private bindSocketHandlers(ws: WebSocketLike): void {
    ws.on("message", (...args: unknown[]) => {
      if (this.handedOffTunnelSockets.has(ws)) return;
      const data = args[0] as Buffer | ArrayBuffer | Buffer[] | string;
      try {
        this.frameSocket(ws).receive(typeof data === "string" ? data : bufferFromWsData(data));
      } catch (error) {
        if (!(error instanceof FrameTransportProtocolError)) throw error;
        ws.close(1002, "Invalid frame transport");
      }
    });

    ws.on("close", async (...args: unknown[]) => {
      if (this.handedOffTunnelSockets.has(ws)) return;
      const code = args[0];
      const reason = args[1];
      await this.releaseSocket(ws, {
        code: typeof code === "number" ? code : undefined,
        reason,
      });
    });

    ws.on("error", async (...args: unknown[]) => {
      if (this.handedOffTunnelSockets.has(ws)) return;
      const error = args[0];
      const err = error instanceof Error ? error : new Error(String(error));
      const active = this.sessions.get(ws);
      const pending = this.pendingConnections.get(ws);
      const log = active?.connectionLogger ?? pending?.connectionLogger ?? this.logger;
      log.error({ err }, "Client error");
      await this.releaseSocket(ws, { error: err });
    });
  }

  /**
   * Socket teardown after error or close. Frames the peer sent before the socket failed still
   * apply, as they do uncompressed, so the session stays attached until they are delivered.
   * Responses to them stop at the closed socket.
   */
  private async releaseSocket(ws: WebSocketLike, details: SocketDetachDetails): Promise<void> {
    const transport = this.frameSockets.get(ws);
    await transport?.flushInbound();
    transport?.close();
    await this.detachSocket(ws, details);
  }

  public resolveVoiceSpeakHandler(callerAgentId: string): VoiceSpeakHandler | null {
    return this.voiceSpeakHandlers.get(callerAgentId) ?? null;
  }

  public resolveVoiceCallerContext(callerAgentId: string): VoiceCallerContext | null {
    return this.voiceCallerContexts.get(callerAgentId) ?? null;
  }

  private async detachSocket(ws: WebSocketLike, details: SocketDetachDetails): Promise<void> {
    this.hostLinks.get(ws)?.close();
    this.hostLinks.delete(ws);

    this.applicationSocketLease.release(ws);
    const identity = this.socketIdentities.get(ws);
    const identityFields = identity ? toConnectionLogFields(identity) : {};
    const pending = this.clearPendingConnection(ws);
    if (pending) {
      this.incrementRuntimeCounter("pendingDisconnected");
      pending.connectionLogger.info(
        {
          ...identityFields,
          code: details.code,
          reason: stringifyCloseReason(details.reason),
        },
        "Pending client disconnected",
      );
      this.socketIdentities.delete(ws);
      this.finishPluginSocketCleanup(ws);
      return;
    }

    const connection = this.sessions.get(ws);
    if (!connection) {
      if (identity) {
        this.logger.info(
          {
            ...identityFields,
            code: details.code,
            reason: stringifyCloseReason(details.reason),
          },
          "Client socket closed without active session",
        );
        this.socketIdentities.delete(ws);
      }
      this.finishPluginSocketCleanup(ws);
      return;
    }

    this.sessions.delete(ws);
    connection.sockets.delete(ws);
    connection.session.clearAgentTimelineSubscription(ws);
    this.socketIdentities.delete(ws);
    this.connectedClientsNotifier.notify();

    if (connection.sockets.size === 0) {
      if (connection.lifecycle === "ephemeral-plugin") {
        this.pluginSocketIds.delete(ws);
        await this.cleanupConnection(connection, "Plugin session disconnected");
        this.finishPluginSocketCleanup(ws);
        return;
      }
      if (connection.session.isRouted()) {
        await this.cleanupConnection(connection, "Routed session disconnected");
        return;
      }
      // Shutdown owns cleanup of reconnectable sessions, including sockets closed by close().
      if (this.connectionLifecycle === "stopping") return;
      this.incrementRuntimeCounter("sessionDisconnectedWaitingReconnect");
      if (connection.externalDisconnectCleanupTimeout) {
        clearTimeout(connection.externalDisconnectCleanupTimeout);
      }
      const timeout = setTimeout(() => {
        if (connection.externalDisconnectCleanupTimeout !== timeout) {
          return;
        }
        connection.externalDisconnectCleanupTimeout = null;
        void this.cleanupConnection(connection, "Client disconnected (grace timeout)");
      }, EXTERNAL_SESSION_DISCONNECT_GRACE_MS);
      connection.externalDisconnectCleanupTimeout = timeout;

      connection.connectionLogger.info(
        {
          ...identityFields,
          code: details.code,
          reason: stringifyCloseReason(details.reason),
          reconnectGraceMs: EXTERNAL_SESSION_DISCONNECT_GRACE_MS,
        },
        "Client disconnected; waiting for reconnect",
      );
      return;
    }

    if (connection.sockets.size > 0) {
      this.incrementRuntimeCounter("sessionSocketDisconnectedAttached");
      connection.connectionLogger.info(
        {
          ...identityFields,
          remainingSockets: connection.sockets.size,
          code: details.code,
          reason: stringifyCloseReason(details.reason),
        },
        "Client socket disconnected; session remains attached",
      );
      return;
    }

    await this.cleanupConnection(connection, "Client disconnected");
    this.finishPluginSocketCleanup(ws);
  }

  private finishPluginSocketCleanup(ws: WebSocketLike): void {
    const resolve = this.pluginSocketCleanup.get(ws);
    if (!resolve) return;
    this.pluginSocketCleanup.delete(ws);
    resolve();
  }

  private async cleanupConnection(
    connection: SessionConnection,
    logMessage: string,
  ): Promise<void> {
    this.incrementRuntimeCounter("sessionCleanup");
    if (connection.lifecycle === "reconnectable" && connection.externalDisconnectCleanupTimeout) {
      clearTimeout(connection.externalDisconnectCleanupTimeout);
      connection.externalDisconnectCleanupTimeout = null;
    }

    for (const socket of connection.sockets) {
      this.sessions.delete(socket);
      this.socketIdentities.delete(socket);
    }
    connection.sockets.clear();
    if (connection.lifecycle === "reconnectable") {
      const existing = this.externalSessionsByKey.get(connection.sessionKey);
      if (existing === connection) {
        this.externalSessionsByKey.delete(connection.sessionKey);
      }
    }

    connection.connectionLogger.trace(
      { clientId: connection.clientId, totalSessions: this.sessions.size },
      logMessage,
    );
    await connection.session.cleanup();
    this.connectedClientsNotifier.notify();
  }

  private handleInvalidInboundMessage(args: {
    ws: WebSocketLike;
    parsed: unknown;
    parsedMessage: { success: false; error: { message: string } } & Record<string, unknown>;
    pendingConnection: PendingConnection | undefined;
    activeConnection: SessionConnection | undefined;
    log: pino.Logger;
  }): void {
    const { ws, parsed, parsedMessage, pendingConnection, activeConnection, log } = args;
    this.incrementRuntimeCounter("validationFailed");
    if (pendingConnection) {
      pendingConnection.connectionLogger.warn(
        { error: parsedMessage.error.message },
        "Rejected pending message before hello",
      );
      this.clearPendingConnection(ws);
      try {
        ws.close(WS_CLOSE_INVALID_HELLO, "Invalid hello");
      } catch {
        // ignore close errors
      }
      return;
    }

    const requestInfo = extractRequestInfoFromUnknownWsInbound(parsed);
    const isUnknownSchema =
      requestInfo?.requestId != null &&
      typeof parsed === "object" &&
      parsed != null &&
      "type" in parsed &&
      (parsed as { type?: unknown }).type === "session";

    log.warn(
      {
        clientId: activeConnection?.clientId,
        requestId: requestInfo?.requestId,
        requestType: requestInfo?.requestType,
        error: parsedMessage.error.message,
      },
      "WS inbound message validation failed",
    );

    activeConnection?.session.delivery.protocolFailure(ws, {
      ...requestInfo,
      error: isUnknownSchema
        ? `Unknown request, try upgrading the daemon (currently v${this.daemonVersion})`
        : `Invalid message: ${parsedMessage.error.message}`,
      code: isUnknownSchema ? "unknown_schema" : "invalid_message",
    });
  }

  private maybeHandleBinaryFrame(params: {
    ws: WebSocketLike;
    buffer: Buffer;
    activeConnection: SessionConnection | undefined;
    log: pino.Logger;
  }): boolean {
    const { ws, buffer, activeConnection, log } = params;
    const asBytes = asUint8Array(buffer);
    if (!asBytes) {
      return false;
    }
    const decodedFrame = decodeBinaryFrame(asBytes);
    if (asBytes[0] === HOST_ROUTE_OPCODE && !decodedFrame) {
      ws.close(1008, "Invalid host routing frame");
      return true;
    }
    if (decodedFrame?.kind === "host_route" && this.hostLinks.get(ws)?.binary(decodedFrame.frame))
      return true;
    if (!decodedFrame) {
      return false;
    }
    if (!activeConnection) {
      this.incrementRuntimeCounter("binaryBeforeHelloRejected");
      log.warn("Rejected binary frame before hello");
      this.clearPendingConnection(ws);
      try {
        ws.close(WS_CLOSE_INVALID_HELLO, "Session message before hello");
      } catch {
        // ignore close errors
      }
      return true;
    }
    let handling: Promise<void>;
    if (decodedFrame.kind === "plugin") {
      const { frame } = decodedFrame;
      if (frame.opcode !== PluginFrameOpcode.Input) return true;
      handling = this.dispatchSessionMessage(ws, activeConnection, {
        type: "session",
        message: {
          type: "plugin.rpc.invoke.request",
          requestId: frame.requestId,
          pluginId: frame.pluginId,
          method: frame.method,
          input: frame.payload,
        },
      });
    } else {
      handling = activeConnection.session.handleBinaryFrame(decodedFrame, ws);
    }
    void Promise.resolve(handling).catch((error: unknown) => {
      this.handleRawMessageError({
        ws,
        data: buffer,
        error,
        log: activeConnection.connectionLogger,
      });
    });
    return true;
  }

  private handlePendingConnectionMessage(params: {
    ws: WebSocketLike;
    message: WSInboundMessage;
    pendingConnection: PendingConnection;
  }): void {
    const { ws, message, pendingConnection } = params;
    if (message.type === "hello" && !pendingConnection.authenticating) {
      void this.handleHelloSafely({
        ws,
        message,
        pending: pendingConnection,
      });
      return;
    }

    if (message.type === "tunnel_hello" && !pendingConnection.authenticating) {
      this.handleTunnelHello({
        ws,
        message,
        pending: pendingConnection,
      });
      return;
    }

    pendingConnection.connectionLogger.warn(
      {
        messageType: message.type,
      },
      "Rejected pending message before hello",
    );
    this.incrementRuntimeCounter("pendingMessageRejectedBeforeHello");
    this.clearPendingConnection(ws);
    try {
      ws.close(WS_CLOSE_INVALID_HELLO, "Session message before hello");
    } catch {
      // ignore close errors
    }
  }

  private handleTunnelHello(params: {
    ws: WebSocketLike;
    message: WSTunnelHelloMessage;
    pending: PendingConnection;
  }): void {
    const { ws, message, pending } = params;
    this.clearPendingConnection(ws);
    this.socketIdentities.delete(ws);
    this.applicationSocketLease.release(ws);

    const redeemed = this.networkTunnel.redeemTicket(message.ticket);
    if (!redeemed) {
      pending.connectionLogger.warn("Rejected tunnel_hello with invalid or expired ticket");
      this.rejectTunnelHello(
        ws,
        "invalid_ticket",
        "Tunnel ticket is invalid, expired, or already used",
      );
      return;
    }

    // A socket admitted before its first frame (a routed host channel or a Hub
    // socket) also carries the authority ceiling it was admitted with.
    const admittedCeiling = pending.admission?.permissions ?? null;
    if (
      !redeemed.permissions.includes("daemon.manage") ||
      (admittedCeiling && !admittedCeiling.includes("daemon.manage"))
    ) {
      pending.connectionLogger.warn(
        { principalId: redeemed.principalId },
        "Rejected tunnel_hello lacking daemon.manage permission",
      );
      this.rejectTunnelHello(
        ws,
        "unauthorized",
        "Principal is not authorized to open network tunnels",
      );
      return;
    }

    // Mark handed off synchronously before attaching TunnelSession so subsequent
    // binary frames (including pipelined frames on EncryptedRelaySocket) bypass
    // WebSocketServer and FrameTransport completely.
    this.handedOffTunnelSockets.add(ws);
    this.frameSockets.delete(ws);
    this.networkTunnel.attachTunnelSocket(ws, {
      principalId: redeemed.principalId,
      sessionId: redeemed.sessionId,
      logger: pending.connectionLogger,
    });
  }

  private rejectTunnelHello(ws: WebSocketLike, code: string, message: string): void {
    const closeSocket = () => {
      try {
        ws.close(WS_CLOSE_DAEMON_AUTH_FAILED, message);
      } catch {
        // ignore close errors
      }
    };
    try {
      const payload = JSON.stringify({ type: "tunnel_error", code, message });
      const sendResult = ws.send(payload);
      if (sendResult && typeof sendResult.then === "function") {
        void sendResult.catch(() => undefined).finally(closeSocket);
        return;
      }
    } catch {
      // fall through to close
    }
    closeSocket();
  }

  private handleRawMessage(
    ws: WebSocketLike,
    data: Buffer | ArrayBuffer | Buffer[] | string,
  ): void {
    if (
      this.connectionLifecycle === "stopping" ||
      (this.connectionLifecycle === "starting" && !this.pluginSocketIds.has(ws))
    ) {
      return;
    }

    this.applicationSocketLease.renew(ws);

    const activeConnection = this.sessions.get(ws);
    const pendingConnection = this.pendingConnections.get(ws);
    const log =
      activeConnection?.connectionLogger ?? pendingConnection?.connectionLogger ?? this.logger;

    try {
      const buffer = bufferFromWsData(data);
      const binaryHandled = this.maybeHandleBinaryFrame({
        ws,
        buffer,
        activeConnection,
        log,
      });
      if (binaryHandled) {
        return;
      }

      // COMPAT(botsWireNames): a 0.2.3 peer spells Bots messages with their former names.
      const parsed = withBothLabelNamesDeep(
        fromAmbleWire(botsWireToCurrent(JSON.parse(buffer.toString()))),
      );
      if (
        rejectPreparseFrame({
          parsed,
          authority: activeConnection?.session,
          reply: (message) => this.sendToClient(ws, wrapSessionMessage(message)),
        })
      )
        return;
      const parsedMessage = safeParseSkippingUnknownVariants(WSInboundMessageSchema, parsed);
      if (!parsedMessage.success) {
        this.handleInvalidInboundMessage({
          ws,
          parsed,
          parsedMessage,
          pendingConnection,
          activeConnection,
          log,
        });
        return;
      }

      const message = parsedMessage.data;
      this.recordInboundMessageType(message.type);
      logSkippedInboundElements(log, message, parsedMessage.skipped);

      if (message.type === "ping" && activeConnection) {
        // A plugin socket is IPC to a child this daemon already supervises, not
        // an abandonable application socket.
        if (!this.pluginSocketIds.has(ws)) {
          this.applicationSocketLease.claim(ws);
        }
        this.sendToClient(ws, { type: "pong" });
        return;
      }

      if (pendingConnection) {
        this.handlePendingConnectionMessage({
          ws,
          message,
          pendingConnection,
        });
        return;
      }

      if (message.type === "recording_state") {
        return;
      }

      if (!activeConnection) {
        this.incrementRuntimeCounter("missingConnectionForMessage");
        this.logger.error("No connection found for websocket");
        return;
      }

      if (isHandshakeMessage(message)) {
        this.incrementRuntimeCounter("unexpectedHelloOnActiveConnection");
        activeConnection.connectionLogger.warn(
          { messageType: message.type },
          "Received unexpected handshake on active connection",
        );
        try {
          ws.close(WS_CLOSE_INVALID_HELLO, "Unexpected hello");
        } catch {
          // ignore close errors
        }
        return;
      }

      if (message.type === "session") {
        void this.dispatchSessionMessage(ws, activeConnection, message).catch((error: unknown) => {
          this.handleRawMessageError({ ws, data, error, log: activeConnection.connectionLogger });
        });
      }
    } catch (error) {
      this.handleRawMessageError({ ws, data, error, log });
    }
  }

  private hostLink(ws: WebSocketLike, connection: SessionConnection): DaemonLinkEndpoint {
    let link = this.hostLinks.get(ws);
    if (!link) {
      link = new DaemonLinkEndpoint({
        identity: JSON.stringify([connection.principalId, connection.clientId]),
        permissions: () => connection.session.getPermissions(),
        routed: () => connection.session.isRouted(),
        bufferedAmount: () => this.socketBufferedAmount(ws),
        delivery: connection.session.delivery,
        admit: (socket, permissions) => {
          this.socketViaSessionIds.set(socket, connection.session.getSessionId());
          return this.attachSocket(socket, undefined, undefined, false, {
            ...this.channelRestrictions(ws),
            principalId: connection.principalId,
            permissions,
            authMethod: connection.authMethod,
          });
        },
        onChannelsChanged: () => this.connectedClientsNotifier.notify(),
      });
      this.hostLinks.set(ws, link);
      connection.servesHostLink = true;
      this.connectedClientsNotifier.notify();
    }
    return link;
  }

  /**
   * A connected-host channel runs over this socket, so it stays exactly as remote, as
   * restricted and on the same viewing route as the socket itself.
   */
  private channelRestrictions(ws: WebSocketLike): Partial<SessionAdmission> {
    const admission = this.socketAdmissions.get(ws);
    const identity = this.socketIdentities.get(ws);
    if (!admission || !identity) throw new Error("Host channel admission unavailable");
    return {
      ...(this.isRemoteAdmission(ws, admission) ? { isRemote: true } : {}),
      ...(admission.viewerDesktop ? { viewerDesktop: true as const } : {}),
      attestedRoute: identity.attestedRoute,
      inheritedPeer: identity.peer,
    };
  }

  private async dispatchSessionMessage(
    ws: WebSocketLike,
    activeConnection: SessionConnection,
    message: Extract<WSInboundMessage, { type: "session" }>,
  ): Promise<void> {
    // A limited device never links computers: that route runs on permissions, not on toggles.
    const link =
      !activeConnection.session.isLimitedDevice?.() &&
      (message.message.type === "hosts.link.open.request" || this.hostLinks.has(ws))
        ? this.hostLink(ws, activeConnection)
        : null;
    if (link?.handles(message.message)) {
      await activeConnection.session.delivery.request(ws, message.message, () =>
        link.dispatch(message.message),
      );
      return;
    }
    this.recordInboundSessionRequestType(message.message.type);
    const controlRpc = getControlRpcLogInfo(message.message);
    if (controlRpc) {
      const identity = this.socketIdentities.get(ws);
      let connectionFields: Record<string, unknown>;
      if (identity) {
        connectionFields = toConnectionLogFields(identity);
      } else {
        connectionFields = { clientId: activeConnection.clientId };
      }
      activeConnection.connectionLogger.warn(
        {
          ...connectionFields,
          ...controlRpc,
        },
        "ws_control_rpc_received",
      );
    }
    const session = activeConnection.session;
    const sessionInflightAtStart = (this.sessionInflightCounts.get(session) ?? 0) + 1;
    this.sessionInflightCounts.set(session, sessionInflightAtStart);
    const daemonInflightAtStart = this.daemonInflightRequests + 1;
    this.daemonInflightRequests = daemonInflightAtStart;
    const tracker: InflightRequestTracker = {
      session,
      sessionPeak: sessionInflightAtStart,
      daemonPeak: daemonInflightAtStart,
    };
    for (const active of this.activeInflightTrackers) {
      if (active.session === session && sessionInflightAtStart > active.sessionPeak) {
        active.sessionPeak = sessionInflightAtStart;
      }
      if (daemonInflightAtStart > active.daemonPeak) {
        active.daemonPeak = daemonInflightAtStart;
      }
    }
    this.activeInflightTrackers.add(tracker);

    const startMs = this.monotonicNow();
    const timings = tracksRequestPhases(message.message.type)
      ? new RequestTimings(() => this.monotonicNow(), startMs)
      : undefined;
    const endActivity = this.mainThreadActivity.begin(message.message.type);
    try {
      await session.handleMessage(message.message, ws, timings);
    } finally {
      endActivity();
      this.activeInflightTrackers.delete(tracker);
      this.daemonInflightRequests = Math.max(0, this.daemonInflightRequests - 1);
      const nextSessionInflight = (this.sessionInflightCounts.get(session) ?? 1) - 1;
      if (nextSessionInflight <= 0) {
        this.sessionInflightCounts.delete(session);
      } else {
        this.sessionInflightCounts.set(session, nextSessionInflight);
      }
    }
    const endMs = this.monotonicNow();
    const durationMs = endMs - startMs;
    this.recordRequestLatency(message.message.type, durationMs);

    if (durationMs >= SLOW_REQUEST_THRESHOLD_MS) {
      const suspend = this.suspendGapDetector.measureOverlap(startMs, endMs);
      activeConnection.connectionLogger.warn(
        {
          requestType: message.message.type,
          ...getPluginRpcLogFields(message.message),
          durationMs: Math.round(durationMs),
          ...(timings ? { phasesMs: finishRequestTimings(timings, endMs) } : {}),
          inflightRequests: tracker.sessionPeak,
          inflightAtStart: sessionInflightAtStart,
          daemonInflightRequests: tracker.daemonPeak,
          daemonInflightAtStart,
          ...(suspend.spannedSuspend
            ? { spannedSuspend: true, suspendGapMs: suspend.suspendGapMs }
            : {}),
        },
        "ws_slow_request",
      );
    }
  }

  private handleRawMessageError(params: {
    ws: WebSocketLike;
    data: Buffer | ArrayBuffer | Buffer[] | string;
    error: unknown;
    log: pino.Logger;
  }): void {
    const { ws, data, error, log } = params;
    const err = error instanceof Error ? error : new Error(String(error));
    // Inbound frames can contain hello.auth.password or session secrets.
    log.error({ errorName: err.name }, "Failed to parse/handle message");

    if (this.pendingConnections.has(ws)) {
      this.clearPendingConnection(ws);
      try {
        ws.close(WS_CLOSE_INVALID_HELLO, "Invalid hello");
      } catch {
        // ignore close errors
      }
      return;
    }

    const requestInfo = extractRequestInfoFromUnknownWsInbound(
      this.decodeRawMessagePayloadForError(data),
    );
    this.sessions.get(ws)?.session.delivery.protocolFailure(ws, {
      ...requestInfo,
      error: `Invalid message: ${err.message}`,
      code: "invalid_message",
    });
  }

  private decodeRawMessagePayloadForError(data: Buffer | ArrayBuffer | Buffer[] | string): unknown {
    try {
      return JSON.parse(bufferFromWsData(data).toString());
    } catch {
      return null;
    }
  }

  private incrementRuntimeCounter(counter: keyof WebSocketRuntimeCounters): void {
    this.runtimeMetrics.incrementCounter(counter);
  }

  private recordInboundMessageType(type: string): void {
    this.runtimeMetrics.recordInboundMessage(type);
  }

  private recordInboundSessionRequestType(type: string): void {
    this.runtimeMetrics.recordInboundSessionRequest(type);
  }

  private recordRequestLatency(type: string, durationMs: number): void {
    this.runtimeMetrics.recordRequestLatency(type, durationMs);
  }

  private collectSessionRuntimeMetrics(): WebSocketRuntimeMetrics {
    const uniqueConnections = new Set<SessionConnection>(this.externalSessionsByKey.values());
    let terminalDirectorySubscriptionCount = 0;
    let terminalSubscriptionCount = 0;
    let workspaceGitWatchedDirectoryCount = 0;
    let workspaceGitWorkspaceRecordCount = 0;
    let workspaceGitSubscriptionCount = 0;
    let inflightRequests = 0;
    let peakInflightRequests = 0;

    for (const connection of uniqueConnections) {
      const sessionMetrics = connection.session.getRuntimeMetrics();
      terminalDirectorySubscriptionCount += sessionMetrics.terminalDirectorySubscriptionCount;
      terminalSubscriptionCount += sessionMetrics.terminalSubscriptionCount;
      workspaceGitWatchedDirectoryCount += sessionMetrics.workspaceGitWatchedDirectoryCount;
      workspaceGitWorkspaceRecordCount += sessionMetrics.workspaceGitWorkspaceRecordCount;
      workspaceGitSubscriptionCount += sessionMetrics.workspaceGitSubscriptionCount;
      inflightRequests += sessionMetrics.inflightRequests;
      peakInflightRequests = Math.max(peakInflightRequests, sessionMetrics.peakInflightRequests);
      connection.session.resetPeakInflight();
    }

    return {
      ...this.checkoutDiffManager.getMetrics(),
      terminalDirectorySubscriptionCount,
      terminalSubscriptionCount,
      workspaceGitWatchedDirectoryCount,
      workspaceGitWorkspaceRecordCount,
      workspaceGitSubscriptionCount,
      inflightRequests,
      peakInflightRequests,
    };
  }

  private flushRuntimeMetrics(options?: { final?: boolean }): void {
    const runtimeMetrics = this.runtimeMetrics.snapshotAndReset();
    const activeConnections = new Set<SessionConnection>(this.sessions.values()).size;
    const activeSockets = this.sessions.size;
    const pendingConnections = this.pendingConnections.size;
    const reconnectGraceSessions = [...this.externalSessionsByKey.values()].filter(
      (connection) =>
        connection.sockets.size === 0 && connection.externalDisconnectCleanupTimeout !== null,
    ).length;
    const sessionMetrics = this.collectSessionRuntimeMetrics();
    const agentSnapshot = this.agentManager.getMetricsSnapshot();
    const gitCommandMetrics = snapshotGitCommandRuntimeMetrics();
    const loggedMetrics = {
      windowMs: runtimeMetrics.windowMs,
      final: Boolean(options?.final),
      sessions: {
        activeConnections,
        externalSessionKeys: this.externalSessionsByKey.size,
        reconnectGraceSessions,
      },
      sockets: {
        activeSockets,
        pendingConnections,
      },
      counters: runtimeMetrics.counters,
      inboundMessageTypesTop: runtimeMetrics.inboundMessageTypesTop,
      inboundSessionRequestTypesTop: runtimeMetrics.inboundSessionRequestTypesTop,
      outboundMessageTypesTop: runtimeMetrics.outboundMessageTypesTop,
      outboundSessionMessageTypesTop: runtimeMetrics.outboundSessionMessageTypesTop,
      outboundAgentStreamTypesTop: runtimeMetrics.outboundAgentStreamTypesTop,
      outboundAgentStreamAgentsTop: runtimeMetrics.outboundAgentStreamAgentsTop,
      outboundBinaryFrameTypesTop: runtimeMetrics.outboundBinaryFrameTypesTop,
      bufferedAmount: runtimeMetrics.bufferedAmount,
      eventLoopDelay: this.snapshotEventLoopDelay(),
      uptimeSeconds: getProcessUptimeSeconds(),
      memory: getProcessMemoryDiagnostics(),
      runtime: sessionMetrics,
      latency: runtimeMetrics.latency,
      agents: agentSnapshot,
      git: {
        commands: gitCommandMetrics,
        workspaceService: this.workspaceGitService.getMetrics(),
      },
    } satisfies WebSocketRuntimeMetricsLogPayload;

    this.lastRuntimeMetricsSnapshot = {
      collectedAt: new Date().toISOString(),
      ...loggedMetrics,
    };
    this.logger.info(loggedMetrics, "ws_runtime_metrics");
  }

  private getClientActivityState(session: Session, source: object): ClientPresenceState {
    const activity = session.getClientActivity(source);
    if (!activity) {
      return {
        appVisible: false,
        focusedAgentId: null,
        focusedTerminalId: null,
        lastActivityAtMs: null,
      };
    }

    return {
      appVisible: activity.appVisible,
      focusedAgentId: activity.focusedAgentId,
      focusedTerminalId: activity.focusedTerminalId,
      lastActivityAtMs: activity.lastActivityAt.getTime(),
    };
  }

  private isActiveDeviceFirstEnabled(): boolean {
    try {
      return this.daemonConfigStore.get?.()?.notifyActiveClientFirst === true;
    } catch {
      return false;
    }
  }

  /** Connected clients touched within the last two minutes, keyed like push token leases. */
  private listActivePushDeviceKeys(nowMs: number): ReadonlySet<string> {
    const keys = new Set<string>();
    for (const connection of this.sessions.values()) {
      if (connection.lifecycle === "ephemeral-plugin") continue;
      const session = connection.session as Session & {
        getMostRecentClientActivityAt?: () => Date | null;
      };
      const latest =
        typeof session.getMostRecentClientActivityAt === "function"
          ? session.getMostRecentClientActivityAt()
          : (session.getClientActivity?.()?.lastActivityAt ?? null);
      if (!latest) continue;
      const at = Math.min(latest.getTime(), nowMs);
      if (!Number.isFinite(at) || nowMs - at > ACTIVE_DEVICE_WINDOW_MS) continue;
      const key = pushDeviceKey(connection.principalId, connection.clientId);
      if (key) keys.add(key);
    }
    return keys;
  }

  private async isPushChatStillUnread(payload: {
    data?: Record<string, unknown>;
  }): Promise<boolean> {
    const agentId =
      typeof payload.data?.agentId === "string" && payload.data.agentId.length > 0
        ? payload.data.agentId
        : null;
    if (!agentId) return true;
    const agent = this.agentManager.getAgent(agentId);
    if (agent) {
      const attention = (agent as { attention?: { requiresAttention?: boolean } }).attention;
      return attention?.requiresAttention === true;
    }
    const record = await this.agentStorage.get(agentId).catch(() => null);
    return record !== null && !record.archivedAt && record.requiresAttention === true;
  }

  /**
   * With active-device-first on, a present non-focused recipient is notified in-app now;
   * other devices are pushed immediately or after the handoff through the push owner.
   */
  private notifyAgentAttentionPush(input: {
    readonly plan: NotificationPlan;
    readonly silent: boolean;
    readonly recipientDeviceKeys: readonly (string | null)[];
    readonly payload: Parameters<PushNotificationSender["send"]>[0];
    readonly kind: Parameters<PushNotificationSender["send"]>[1];
    readonly sources: Parameters<PushNotificationSender["send"]>[2];
    readonly agentId: string;
    readonly scheduledRun?: { scheduleId: string; runId: string } | null;
  }): void {
    const recipientIndex = input.plan.inAppRecipientIndex;
    const presentKey =
      recipientIndex === null ? null : (input.recipientDeviceKeys[recipientIndex] ?? null);
    const notifyPresent =
      this.isActiveDeviceFirstEnabled() && !input.silent && recipientIndex !== null;
    const scheduledRun = input.scheduledRun ?? null;
    const record = (outcome: Parameters<ScheduleService["recordScheduledPushOutcome"]>[1]) => {
      if (!scheduledRun) return;
      void this.scheduleService.recordScheduledPushOutcome(scheduledRun, outcome).catch((err) => {
        this.logger.warn(
          { err, agentId: input.agentId, ...scheduledRun },
          "Failed to record scheduled push outcome",
        );
      });
    };
    if (!input.plan.shouldPush && !notifyPresent) {
      if (scheduledRun && (input.silent || !input.plan.shouldPush)) {
        record({
          outcome: "muted",
          reason: input.silent ? "nothing_to_report" : "on_screen",
        });
      }
      return;
    }
    const alreadyNotifiedDevices = notifyPresent && presentKey ? [presentKey] : undefined;
    void (async () => {
      try {
        const outcome = await this.pushNotificationSender.send(
          input.payload,
          input.kind,
          input.sources,
          alreadyNotifiedDevices ? { alreadyNotifiedDevices } : undefined,
        );
        if (!outcome || !scheduledRun) return;
        record(
          outcome.reason
            ? { outcome: outcome.outcome, reason: outcome.reason }
            : { outcome: outcome.outcome },
        );
      } catch (err) {
        this.logger.warn({ err, agentId: input.agentId }, "Failed to send push notification");
        record({ outcome: "failed", reason: "send_error" });
      }
    })();
  }

  private async attentionRecipients(
    agent: NonNullable<ReturnType<AgentManager["getAgent"]>>,
    workspaceId: string,
  ) {
    const clientEntries: Array<{
      ws: WebSocketLike;
      state: ClientPresenceState;
      deviceKey: string | null;
    }> = [];

    for (const [ws, connection] of this.sessions) {
      if (connection.session.maySee?.("agent_attention_required") === false) continue;
      if (
        !(await connection.session.supportsAgentWorkspaceForSource(workspaceId, ws)) ||
        (connection.session.delivery.isModern(ws)
          ? !connection.session.wantsSourceEvent(ws, "agent_attention_required")
          : !(await connection.session.subscribesToAgent(agent, ws)))
      )
        continue;
      clientEntries.push({
        ws,
        state: this.getClientActivityState(connection.session, ws),
        deviceKey: pushDeviceKey(connection.principalId, connection.clientId),
      });
    }
    return clientEntries;
  }

  private async broadcastAgentAttention(params: AgentAttentionEvent): Promise<void> {
    const agent = this.agentManager.getAgent(params.agentId);
    if (!agent?.workspaceId) {
      return;
    }
    // Captured before the first await: the schedule run is active on this call stack.
    const scheduledRun = this.scheduleService.scheduledPushTargetForAgent(params.agentId);
    const clientEntries = await this.attentionRecipients(agent, agent.workspaceId);

    const notificationEntries = clientEntries.filter(({ ws }) =>
      this.sessions.get(ws)?.session.wantsSourceNotification(ws, "agent_attention_required"),
    );
    const allStates = notificationEntries.map((e) => e.state);
    const nowMs = Date.now();
    const assistantMessage =
      params.reason === "finished" && params.finishedTurnId !== undefined
        ? await this.agentManager.getLastAssistantMessage(params.agentId, params.finishedTurnId)
        : null;
    const builtNotification = buildAgentAttentionNotificationPayload({
      reason: params.reason,
      serverId: this.serverId,
      workspaceId: agent.workspaceId,
      agentId: params.agentId,
      assistantMessage,
      permissionRequest: findLatestPermissionRequest(agent.pendingPermissions),
    });
    const notification = withNoticeText(builtNotification, params.notice);

    // A finished turn that wrote nothing still updates every client, but notifies nobody and
    // does not use up the one notification an unread finish gets.
    const silent = await this.finishedWithoutReply(params.agentId, params.reason, params.notice);
    // A muted Bot still updates every client's badges; it just notifies nobody.
    const muted = await this.mutedByBotLevel(params.agentId, params.reason);
    if (muted && scheduledRun) this.recordMutedScheduledPush(params.agentId, scheduledRun);
    const plan =
      silent || muted
        ? { inAppRecipientIndex: null, shouldPush: false, suppressedByFocus: false }
        : this.planOncePerUnreadFinish(
            params,
            computeNotificationPlan({
              allStates,
              focusTarget: { kind: "agent", id: params.agentId },
              pushEligible: isPushEligibleAttentionReason(params.reason),
              nowMs,
            }),
          );

    this.notifyAgentAttentionPush({
      plan,
      silent,
      recipientDeviceKeys: notificationEntries.map((entry) => entry.deviceKey),
      payload: withNotificationSender(notification, agent.labels),
      kind: { kind: "agent", reason: params.reason },
      sources: params.sources,
      agentId: params.agentId,
      scheduledRun: muted ? null : scheduledRun,
    });

    for (const { ws } of clientEntries) {
      const shouldNotify =
        plan.inAppRecipientIndex !== null &&
        notificationEntries[plan.inAppRecipientIndex]?.ws === ws;
      const timestamp = new Date().toISOString();
      const connection = this.sessions.get(ws);
      const attentionPayload = {
        agentId: params.agentId,
        reason: params.reason,
        timestamp,
        shouldNotify,
        ...pushPlannedFor(plan, notificationEntries, ws),
        notification,
      };
      const message = wrapSessionMessage(
        connection?.session.delivery.isModern(ws) ||
          connection?.session.supportsForSource(CLIENT_CAPS.selectiveAgentTimeline, ws)
          ? {
              type: "agent_attention_required",
              payload: attentionPayload,
            }
          : {
              type: "agent_stream",
              payload: {
                agentId: params.agentId,
                event: {
                  type: "attention_required",
                  provider: params.provider,
                  reason: params.reason,
                  timestamp,
                  shouldNotify,
                  notification,
                },
                timestamp,
              },
            },
      );

      if (message.type === "session" && this.sessions.get(ws)?.session.delivery.isModern(ws))
        this.sessions.get(ws)!.session.publishToSource(ws, message.message);
      else this.sendToClient(ws, message);
    }
  }

  setBotNotifyLevels(read: (agentId: string) => Promise<BotNotifyLevel>): void {
    this.botNotifyLevel = read;
  }

  private async mutedByBotLevel(
    agentId: string,
    reason: "finished" | "error" | "permission",
  ): Promise<boolean> {
    try {
      const level = (await this.botNotifyLevel?.(agentId)) ?? "all";
      return botNotificationMuted(level, reason);
    } catch (err) {
      // An unreadable level must not silence a question that is waiting.
      this.logger.warn({ err, agentId }, "Failed to read the Bot's notification level");
      return false;
    }
  }

  private recordMutedScheduledPush(
    agentId: string,
    run: { scheduleId: string; runId: string },
  ): void {
    void this.scheduleService
      .recordScheduledPushOutcome(run, { outcome: "muted", reason: "job_muted" })
      .catch((err) => {
        this.logger.warn({ err, agentId, ...run }, "Failed to record scheduled push outcome");
      });
  }

  private async finishedWithoutReply(
    agentId: string,
    reason: "finished" | "error" | "permission",
    notice: unknown,
  ): Promise<boolean> {
    if (reason !== "finished" || notice) return false;
    const reply = await this.agentManager.getReplySinceLatestPrompt(agentId);
    return !hasNotifiableAttentionContent(reason, reply);
  }

  public evictAgentNotificationState(agentId: string): void {
    this.notifiedUnreadFinishAt.delete(agentId);
  }

  // An agent can finish many times while its first finish is unread, for example when it
  // reacts to each event of a background task. The user hears about an unread finish once.
  // A finish that was not delivered, because the user had the agent on screen, does not count.
  private planOncePerUnreadFinish(
    params: { agentId: string; reason: string; attentionTimestamp: Date | null },
    plan: NotificationPlan,
  ): NotificationPlan {
    if (params.reason !== "finished" || params.attentionTimestamp === null) {
      return plan;
    }
    const unreadFinishAt = params.attentionTimestamp.getTime();
    if (this.notifiedUnreadFinishAt.get(params.agentId) === unreadFinishAt) {
      return { inAppRecipientIndex: null, shouldPush: false, suppressedByFocus: false };
    }
    if (plan.shouldPush || plan.inAppRecipientIndex !== null) {
      this.notifiedUnreadFinishAt.set(params.agentId, unreadFinishAt);
    }
    return plan;
  }

  private async broadcastTerminalAttention(params: {
    terminalId: string;
    cwd: string;
    workspaceId?: string;
    terminalName: string;
    reason: TerminalAttentionReason;
  }): Promise<void> {
    const clientEntries: Array<{
      ws: WebSocketLike;
      state: ClientPresenceState;
    }> = [];

    for (const [ws, connection] of this.sessions) {
      if (connection.session.maySee?.("terminal_attention_required") === false) continue;
      if (
        connection.session.delivery.isModern(ws)
          ? !connection.session.wantsSourceEvent(ws, "terminal_attention_required")
          : !(await connection.session.subscribesToTerminalDirectory(
              {
                cwd: params.cwd,
                ...(params.workspaceId ? { workspaceId: params.workspaceId } : {}),
              },
              ws,
            ))
      ) {
        continue;
      }
      clientEntries.push({
        ws,
        state: this.getClientActivityState(connection.session, ws),
      });
    }

    const notificationEntries = clientEntries.filter(({ ws }) =>
      this.sessions.get(ws)?.session.wantsSourceNotification(ws, "terminal_attention_required"),
    );
    const allStates = notificationEntries.map((e) => e.state);
    const nowMs = Date.now();
    const workspaceId = params.workspaceId;

    const plan = computeNotificationPlan({
      allStates,
      focusTarget: { kind: "terminal", id: params.terminalId },
      pushEligible: true,
      nowMs,
    });

    const title = terminalAttentionTitle(params.reason);
    const body = params.terminalName;

    if (plan.shouldPush) {
      void this.pushNotificationSender
        .send(
          {
            title,
            body,
            data: {
              serverId: this.serverId,
              terminalId: params.terminalId,
              cwd: params.cwd,
              ...(workspaceId ? { workspaceId } : {}),
            },
          },
          { kind: "terminal", reason: params.reason },
        )
        .catch((err) => {
          this.logger.warn(
            { err, terminalId: params.terminalId },
            "Failed to send push notification",
          );
        });
    }

    for (const { ws } of clientEntries) {
      const shouldNotify =
        plan.inAppRecipientIndex !== null &&
        notificationEntries[plan.inAppRecipientIndex]?.ws === ws;
      const message = wrapSessionMessage({
        type: "terminal_attention_required",
        payload: {
          serverId: this.serverId,
          terminalId: params.terminalId,
          cwd: params.cwd,
          ...(workspaceId ? { workspaceId } : {}),
          reason: params.reason,
          title,
          body,
          shouldNotify,
          ...pushPlannedFor(plan, notificationEntries, ws),
        },
      });
      if (message.type === "session" && this.sessions.get(ws)?.session.delivery.isModern(ws))
        this.sessions.get(ws)!.session.publishToSource(ws, message.message);
      else this.sendToClient(ws, message);
    }
  }

  public sendPluginNotification(params: {
    pluginId: string;
    notificationId: string;
    title: string;
    body: string;
    open?: import("@getpaseo/protocol/messages").PluginNotificationOpenTarget;
    data?: Record<string, import("@getpaseo/protocol/agent-types").JsonValue>;
  }): PluginNotificationDelivery {
    const clientEntries: Array<{
      ws: WebSocketLike;
      state: ClientPresenceState;
    }> = [];

    for (const [ws, connection] of this.sessions) {
      if (this.pluginSocketIds.has(ws)) {
        continue;
      }
      if (connection.session.maySee?.("plugin.notification") === false) continue;
      if (!connection.session.wantsSourceEvent(ws, "plugin.notification")) {
        continue;
      }
      clientEntries.push({
        ws,
        state: this.getClientActivityState(connection.session, ws),
      });
    }

    const notificationEntries = clientEntries.filter(({ ws }) =>
      this.sessions.get(ws)?.session.wantsSourceNotification(ws, "plugin.notification"),
    );
    const allStates = notificationEntries.map((entry) => entry.state);
    const nowMs = Date.now();
    const plan = computeNotificationPlan({
      allStates,
      focusTarget: pluginNotificationFocus(params.open),
      pushEligible: true,
      nowMs,
    });

    if (plan.shouldPush) {
      void this.pushNotificationSender
        .send(
          {
            title: params.title,
            body: params.body,
            data: {
              kind: "plugin",
              serverId: this.serverId,
              pluginId: params.pluginId,
              notificationId: params.notificationId,
              ...(params.open ? { open: params.open } : {}),
              ...(params.data ? { data: params.data } : {}),
            },
          },
          { kind: "plugin", pluginId: params.pluginId },
        )
        .catch((err) => {
          this.logger.warn(
            { err, pluginId: params.pluginId, notificationId: params.notificationId },
            "Failed to send plugin push notification",
          );
        });
    }

    for (const { ws } of clientEntries) {
      const shouldNotify =
        plan.inAppRecipientIndex !== null &&
        notificationEntries[plan.inAppRecipientIndex]?.ws === ws;
      const message = wrapSessionMessage({
        type: "plugin.notification",
        payload: {
          serverId: this.serverId,
          pluginId: params.pluginId,
          notificationId: params.notificationId,
          title: params.title,
          body: params.body,
          ...(params.open ? { open: params.open } : {}),
          ...(params.data ? { data: params.data } : {}),
          shouldNotify,
        },
      });
      if (message.type === "session" && this.sessions.get(ws)?.session.delivery.isModern(ws))
        this.sessions.get(ws)!.session.publishToSource(ws, message.message);
      else this.sendToClient(ws, message);
    }

    return plan.suppressedByFocus
      ? { status: "suppressed", reason: "focused" }
      : { status: "delivered" };
  }
}

/** Tells a connected client that it is one a push is meant for, so it can alert itself. */
function pushPlannedFor(
  plan: NotificationPlan,
  recipients: ReadonlyArray<{ ws: WebSocketLike }>,
  ws: WebSocketLike,
): { pushPlanned?: true } {
  return plan.shouldPush && recipients.some((entry) => entry.ws === ws)
    ? { pushPlanned: true }
    : {};
}

interface SocketRequestMetadata {
  localEndpoint?: string;
  host?: string;
  origin?: string;
  userAgent?: string;
  remoteAddress?: string;
}

function createWebSocketConnectionIdentity(
  request: unknown,
  requestMetadata: SocketRequestMetadata,
  metadata: ExternalSocketMetadata | undefined,
  admission?: SessionAdmission | null,
): WebSocketConnectionIdentity {
  const peer =
    admission?.inheritedPeer ?? resolveConnectionPeer(request, requestMetadata, metadata);
  return {
    connectionId: `conn_${randomUUID().replaceAll("-", "")}`,
    transport: metadata?.transport ?? "direct",
    attestedRoute: resolveAttestedViewingRoute({
      peer,
      external: admission?.isRemote === true || metadata !== undefined,
      transport: metadata?.transport,
      attestedRoute: admission?.attestedRoute,
    }),
    peer,
    browserOrigin: requestMetadata.origin !== undefined,
    ...(requestMetadata.host ? { host: requestMetadata.host } : {}),
    ...(requestMetadata.origin ? { origin: requestMetadata.origin } : {}),
    ...(requestMetadata.userAgent ? { userAgent: requestMetadata.userAgent } : {}),
    ...(requestMetadata.remoteAddress ? { remoteAddress: requestMetadata.remoteAddress } : {}),
    ...(metadata?.relayConnectionId ? { relayConnectionId: metadata.relayConnectionId } : {}),
    ...(metadata?.securityMode ? { securityMode: metadata.securityMode } : {}),
    ...(metadata?.hubDaemonId ? { hubDaemonId: metadata.hubDaemonId } : {}),
  };
}

function logSkippedInboundElements(
  log: pino.Logger,
  message: WSInboundMessage,
  skipped: readonly WirePath[],
): void {
  if (skipped.length === 0) return;
  log.warn(
    {
      messageType: message.type === "session" ? message.message.type : message.type,
      skipped: skipped.map((path) => path.join(".")),
    },
    "Skipped inbound message elements this daemon does not recognize",
  );
}

function isHandshakeMessage(message: WSInboundMessage): boolean {
  return message.type === "hello" || message.type === "tunnel_hello";
}

function applySessionPermissionCeiling(
  admission: SessionAdmission | null,
  sessionPermissions: readonly DaemonPermission[] | undefined,
): SessionAdmission {
  if (!admission) throw new Error("Admitted hello has no session admission");
  if (!sessionPermissions) return admission;
  return {
    ...admission,
    permissions: admission.permissions.filter((permission) =>
      sessionPermissions.includes(permission),
    ),
  };
}

interface SessionStanding {
  isRemote: boolean;
  viewerDesktop: boolean;
}

function sessionConnectionKey(
  principalId: string,
  clientId: string,
  authMethod: SessionAuthMethod,
  standing: SessionStanding,
): string {
  const scope =
    authMethod === "local_credential" || authMethod === "hub" || authMethod === "paired"
      ? authMethod
      : "remote";
  return JSON.stringify([principalId, scope, clientId, standing.isRemote, standing.viewerDesktop]);
}

function toConnectionLogFields(identity: WebSocketConnectionIdentity): Record<string, string> {
  return {
    connectionId: identity.connectionId,
    transport: identity.transport,
    peer: identity.peer,
    ...(identity.host ? { host: identity.host } : {}),
    ...(identity.origin ? { origin: identity.origin } : {}),
    ...(identity.userAgent ? { userAgent: identity.userAgent } : {}),
    ...(identity.remoteAddress ? { remoteAddress: identity.remoteAddress } : {}),
    ...(identity.relayConnectionId ? { relayConnectionId: identity.relayConnectionId } : {}),
    ...(identity.securityMode ? { securityMode: identity.securityMode } : {}),
    ...(identity.hubDaemonId ? { hubDaemonId: identity.hubDaemonId } : {}),
    ...(identity.clientId ? { clientId: identity.clientId } : {}),
    ...(identity.sessionId ? { sessionId: identity.sessionId } : {}),
    ...(identity.appVersion ? { appVersion: identity.appVersion } : {}),
  };
}

function resolveConnectionPeer(
  request: unknown,
  requestMetadata: SocketRequestMetadata,
  metadata: ExternalSocketMetadata | undefined,
): WebSocketConnectionIdentity["peer"] {
  if (metadata !== undefined) return "external";
  // A proxy on this computer forwarding a remote client is not a local peer.
  if (hasExternalForwardedClient(request)) return "external";
  if (!requestMetadata.remoteAddress) return "local_ipc";
  return isLoopbackAddress(requestMetadata.remoteAddress) ? "loopback" : "external";
}

function extractSocketRequestMetadata(request: unknown): SocketRequestMetadata {
  if (!request || typeof request !== "object") {
    return {};
  }

  const record = request as {
    headers?: {
      host?: unknown;
      origin?: unknown;
      "user-agent"?: unknown;
    };
    url?: unknown;
    socket?: {
      remoteAddress?: unknown;
      localAddress?: unknown;
      localPort?: unknown;
    };
  };

  const host = typeof record.headers?.host === "string" ? record.headers.host : undefined;
  const origin = typeof record.headers?.origin === "string" ? record.headers.origin : undefined;
  const userAgent =
    typeof record.headers?.["user-agent"] === "string" ? record.headers["user-agent"] : undefined;
  const remoteAddress =
    typeof record.socket?.remoteAddress === "string" ? record.socket.remoteAddress : undefined;

  return {
    ...(typeof record.socket?.localAddress === "string" &&
    typeof record.socket.localPort === "number"
      ? { localEndpoint: `${record.socket.localAddress}:${record.socket.localPort}` }
      : {}),
    ...(host ? { host } : {}),
    ...(origin ? { origin } : {}),
    ...(userAgent ? { userAgent } : {}),
    ...(remoteAddress ? { remoteAddress } : {}),
  };
}

interface HostAuthority {
  hostname: string;
  port: string | null;
}

function stripIpv6Brackets(hostname: string): string {
  return hostname.startsWith("[") && hostname.endsWith("]") ? hostname.slice(1, -1) : hostname;
}

function parseHostAuthority(host: string): HostAuthority | null {
  const trimmed = host.trim();
  if (!trimmed) {
    return null;
  }

  if (trimmed.startsWith("[")) {
    const end = trimmed.indexOf("]");
    if (end === -1) {
      return null;
    }
    const hostname = stripIpv6Brackets(trimmed.slice(0, end + 1)).toLowerCase();
    const rest = trimmed.slice(end + 1);
    if (!rest) {
      return { hostname, port: null };
    }
    if (!rest.startsWith(":")) {
      return null;
    }
    const port = rest.slice(1);
    return port ? { hostname, port } : null;
  }

  const firstColon = trimmed.indexOf(":");
  if (firstColon === -1) {
    return { hostname: trimmed.toLowerCase(), port: null };
  }
  if (trimmed.indexOf(":", firstColon + 1) !== -1) {
    return { hostname: trimmed.toLowerCase(), port: null };
  }
  const hostname = trimmed.slice(0, firstColon).toLowerCase();
  const port = trimmed.slice(firstColon + 1);
  return hostname && port ? { hostname, port } : null;
}

function defaultPortForOriginProtocol(protocol: string): string | null {
  if (protocol === "http:") {
    return "80";
  }
  if (protocol === "https:") {
    return "443";
  }
  return null;
}

const CANONICAL_LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "0:0:0:0:0:0:0:1"]);

// Only canonical loopback hosts are interchangeable; *.localhost subdomains and
// sibling 127.x.y.z addresses remain distinct origins.
function isLoopbackAlias(hostname: string): boolean {
  const normalized = stripIpv6Brackets(hostname).toLowerCase();
  return CANONICAL_LOOPBACK_HOSTS.has(normalized);
}

/**
 * Whether a page at `origin` may talk to the daemon reached at `requestHost`. The WebSocket
 * upgrade and the HTTP CORS check both use it, so a page that can connect can also fetch.
 */
export function isDaemonOriginAllowed(
  origin: string,
  requestHost: string | null,
  allowedOrigins: Set<string>,
): boolean {
  return (
    allowedOrigins.has("*") ||
    allowedOrigins.has(origin) ||
    isWebSocketSameOrigin(origin, requestHost)
  );
}

export function isWebSocketSameOrigin(
  origin: string | undefined,
  requestHost: string | null,
): boolean {
  if (!origin || !requestHost) {
    return false;
  }

  if (origin === `http://${requestHost}` || origin === `https://${requestHost}`) {
    return true;
  }

  let originUrl: URL;
  try {
    originUrl = new URL(origin);
  } catch {
    return false;
  }
  const originPort = originUrl.port || defaultPortForOriginProtocol(originUrl.protocol);
  if (!originPort) {
    return false;
  }

  const requestAuthority = parseHostAuthority(requestHost);
  if (!requestAuthority) {
    return false;
  }
  const requestPort = requestAuthority.port || defaultPortForOriginProtocol(originUrl.protocol);
  if (originPort !== requestPort) {
    return false;
  }

  return isLoopbackAlias(originUrl.hostname) && isLoopbackAlias(requestAuthority.hostname);
}

function selectWebSocketProtocol(
  protocols: Set<string>,
  password: string | undefined,
): string | false {
  if (!password) {
    return protocols.values().next().value ?? false;
  }

  for (const protocol of protocols) {
    const token = extractWsBearerToken(protocol);
    if (token !== null) {
      return protocol;
    }
  }

  return false;
}

function stringifyCloseReason(reason: unknown): string | null {
  if (typeof reason === "string") {
    return reason.length > 0 ? reason : null;
  }
  if (Buffer.isBuffer(reason)) {
    const text = reason.toString();
    return text.length > 0 ? text : null;
  }
  if (reason == null) {
    return null;
  }
  const text = String(reason);
  return text.length > 0 ? text : null;
}

/** Every plugin RPC shares one request type; name the plugin and method so a slow one can be found. */
function getPluginRpcLogFields(
  message: Extract<WSInboundMessage, { type: "session" }>["message"],
): { pluginId: string; method: string } | null {
  if (
    message.type === "plugin.rpc.invoke.request" ||
    message.type === "plugin.rpc.subscribe.request"
  ) {
    return { pluginId: message.pluginId, method: message.method };
  }
  return null;
}

function getControlRpcLogInfo(
  message: Extract<WSInboundMessage, { type: "session" }>["message"],
): { requestType: string; requestId: string; reason?: string } | null {
  if (message.type === "shutdown_server_request") {
    return {
      requestType: message.type,
      requestId: message.requestId,
      reason: CLIENT_SHUTDOWN_RPC_REASON,
    };
  }
  if (message.type === "restart_server_request") {
    const reason = normalizeClientRestartRpcReason(message.reason);
    return {
      requestType: message.type,
      requestId: message.requestId,
      reason,
    };
  }
  if (message.type === "daemon.update.request") {
    return {
      requestType: message.type,
      requestId: message.requestId,
      reason: "daemon_update",
    };
  }
  return null;
}

function extractRequestInfoFromUnknownWsInbound(
  payload: unknown,
): { requestId: string; requestType?: string } | null {
  if (!payload || typeof payload !== "object") {
    return null;
  }

  const record = payload as {
    type?: unknown;
    requestId?: unknown;
    message?: unknown;
  };

  // Session-wrapped messages
  if (record.type === "session" && record.message && typeof record.message === "object") {
    const msg = record.message as { requestId?: unknown; type?: unknown };
    if (typeof msg.requestId === "string") {
      return {
        requestId: msg.requestId,
        ...(typeof msg.type === "string" ? { requestType: msg.type } : {}),
      };
    }
  }

  // Non-session messages (future-proof)
  if (typeof record.requestId === "string") {
    return {
      requestId: record.requestId,
      ...(typeof record.type === "string" ? { requestType: record.type } : {}),
    };
  }

  return null;
}
