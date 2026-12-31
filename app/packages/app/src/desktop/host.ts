// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { IdentityColorName } from "@/styles/identity-colors";
import type {
  OwnerEnrollmentInvitation,
  OwnerConnectionOffer,
  OwnerLanState,
  OwnerLanConfig,
  OwnerLanOffer,
} from "@getpaseo/protocol/owner-lan";
import type { Team, TeamBan, TeamInvitation, TeamMember } from "@getpaseo/protocol/team-access";
import type { HostTransportSpec } from "@getpaseo/protocol/host-target";
import type {
  BrowserProxyEnsureInput,
  BrowserProxyStatus,
  BrowserProxyStatusSnapshot,
} from "@getpaseo/protocol/browser-proxy-status";
import { Platform } from "react-native";
import type {
  PreviewLanConfiguration,
  PreviewLanState,
} from "@/features/mobile-viewer/client-preview";
import { getElectronHost } from "@/desktop/electron/host";
import type {
  ElevatedInputDevice,
  ElevatedRequestResult,
} from "@/features/remote-desktop/whole-desktop/elevated-input-model";
import type { BrowserKeyboardPolicy } from "@/keyboard";
import type { PaseoInternalLinkTarget } from "@getpaseo/protocol/internal-link";
import type { SessionInboundMessage, SessionOutboundMessage } from "@getpaseo/protocol/messages";
import type { DaemonPermission } from "@getpaseo/protocol/messages";
import type { OwnerInvitation, RemoteOffer } from "@getpaseo/protocol/remote-access";
import type {
  AccountDeletionRequest,
  AccountDeletionResult,
} from "@getpaseo/protocol/account-deletion";
import type { SafetyReportRequest, SafetyReportResult } from "@getpaseo/protocol/safety-reporting";
import type {
  HostDirectoryReadRequest,
  HostDirectoryStatus,
} from "@getpaseo/protocol/host-directory";
export type { SafetyReportRequest, SafetyReportResult } from "@getpaseo/protocol/safety-reporting";
export type {
  AccountDeletionRequest,
  AccountDeletionResult,
} from "@getpaseo/protocol/account-deletion";

type BrowserAutomationExecuteRequest = Extract<
  SessionOutboundMessage,
  { type: "browser.automation.execute.request" }
>;
type BrowserAutomationExecuteResponse = Extract<
  SessionInboundMessage,
  { type: "browser.automation.execute.response" }
>;

export type DesktopNotificationPermission = "granted" | "denied" | "default";
export type DesktopWindowChromeMode = "native-mac" | "custom-windows" | "custom-linux";

export interface DesktopDialogAskOptions {
  title?: string;
  okLabel?: string;
  cancelLabel?: string;
  kind?: "info" | "warning" | "error";
}

export interface DesktopDialogOpenOptions {
  title?: string;
  defaultPath?: string;
  directory?: boolean;
  createDirectory?: boolean;
  multiple?: boolean;
  filters?: Array<{
    name: string;
    extensions: string[];
  }>;
}

export interface DesktopDialogAskWithCheckboxOptions extends DesktopDialogAskOptions {
  checkboxLabel: string;
  checkboxChecked?: boolean;
}

export interface DesktopDialogAskWithCheckboxResult {
  confirmed: boolean;
  dontAskAgain: boolean;
}

export interface DesktopDialogBridge {
  ask?: (message: string, options?: DesktopDialogAskOptions) => Promise<boolean>;
  askWithCheckbox?: (
    message: string,
    options: DesktopDialogAskWithCheckboxOptions,
  ) => Promise<DesktopDialogAskWithCheckboxResult>;
  open?: (options?: DesktopDialogOpenOptions) => Promise<string | string[] | null>;
}

export interface DesktopNotificationBridge {
  isSupported?: () => Promise<boolean>;
  sendNotification?: (
    payload: string | { title: string; body?: string; data?: Record<string, unknown> },
  ) => Promise<boolean>;
}

export interface DesktopOpenerBridge {
  openUrl?: (url: string) => Promise<void>;
  listAllowedProtocols?: () => Promise<string[]>;
  resetAllowedProtocols?: () => Promise<void>;
}

export interface DesktopEditorTargetDescriptor {
  id: string;
  label: string;
  kind: "editor" | "file-manager";
  icon:
    | { kind: "image"; dataUrl: string }
    | { kind: "symbol"; name: "folder" | "terminal" | "application" };
}

export interface DesktopEditorOpenTargetInput {
  editorId: string;
  workspacePath: string;
  filePath?: string;
  line?: number;
  column?: number;
}

export interface DesktopEditorBridge {
  listTargets?: (input?: { workspacePath?: string }) => Promise<DesktopEditorTargetDescriptor[]>;
  openTarget?: (input: DesktopEditorOpenTargetInput) => Promise<void>;
  /** Opens a file with the application the operating system associates with it. */
  openDefaultApp?: (input: { path: string }) => Promise<void>;
}

export interface DesktopWebUtilsBridge {
  getPathForFile?: (file: File) => string;
}

export interface DesktopMenuBridge {
  showContextMenu?: (input?: { kind?: "terminal"; hasSelection?: boolean }) => Promise<void>;
  setCapturingShortcut?: (capturing: boolean) => Promise<void>;
  setReserveCtrlR?: (reserved: boolean) => Promise<void>;
}

export interface DesktopWindowChromeUpdate {
  backgroundColor?: string;
  trafficLightOffsetY?: number;
}

/** The floating live card window (desktop app only). */
export interface DesktopFloatingLiveCardBridge {
  isOverlayWindow: boolean;
  open: (state: unknown) => Promise<{ ok: boolean }>;
  close: () => Promise<{ ok: boolean }>;
  sendState: (state: unknown) => void;
  sendControl: (control: unknown) => void;
  onState: (handler: (payload: unknown) => void) => () => void;
  onControl: (handler: (payload: unknown) => void) => () => void;
}
/** Work on this computer (#16): the laptop's switch, grants, active work and typed requests. */
export interface DesktopWorkActiveOperation {
  operationId: string;
  serverId: string;
  computerId: string;
  computerLabel: string;
  agentId?: string;
  class: "read" | "change" | "command";
  summary: string;
  startedAt: number;
}

export interface DesktopWorkComputerAgent {
  agentId: string;
  label?: string;
  mode: "inherit" | "allow" | "deny";
  updatedAt: number;
}

export interface DesktopWorkComputerStatus {
  serverId: string;
  label?: string;
  enabled: boolean;
  classes: { read: boolean; change: boolean; command: boolean };
  agents: DesktopWorkComputerAgent[];
  computerId: string;
  active: DesktopWorkActiveOperation[];
}

export interface DesktopWorkOnThisComputerBridge {
  status: (serverId: string) => Promise<DesktopWorkComputerStatus>;
  setEnabled: (input: {
    serverId: string;
    label?: string;
    enabled: boolean;
  }) => Promise<DesktopWorkComputerStatus>;
  setClass: (input: {
    serverId: string;
    class: "read" | "change" | "command";
    enabled: boolean;
  }) => Promise<DesktopWorkComputerStatus>;
  setAgentMode: (input: {
    serverId: string;
    agentId: string;
    mode: "inherit" | "allow" | "deny";
    label?: string;
  }) => Promise<DesktopWorkComputerStatus>;
  stop: (serverId: string) => Promise<DesktopWorkComputerStatus>;
  cancelHost: (serverId: string) => Promise<{ ok: boolean }>;
  cancelOperation: (operationId: string) => Promise<{ ok: boolean }>;
  forget: (serverId: string) => Promise<{ ok: boolean }>;
  execute: (input: {
    serverId: string;
    computerId: string;
    operationId: string;
    request: unknown;
    ownerAgent?: boolean;
    agentId?: string;
    agentLabel?: string;
  }) => Promise<{
    status: "ok" | "denied" | "unavailable" | "outcome_unknown" | "failed";
    output?: unknown;
    message?: string;
  }>;
  onStatus: (handler: (status: DesktopWorkComputerStatus) => void) => () => void;
}

export interface DesktopPetOverlayBridge {
  isOverlayWindow: boolean;
  open: (request: {
    bounds: { x: number; y: number; width: number; height: number };
    screen?: boolean;
    petId?: string;
  }) => Promise<{ ok: boolean; bounds: { x: number; y: number; width: number; height: number } }>;
  close: (petId?: string) => Promise<{ ok: boolean }>;
  setBounds: (bounds: { x: number; y: number; width: number; height: number }) => void;
  setIgnoreMouse: (ignore: boolean) => void;
  sendState: (state: unknown) => void;
  sendControl: (control: unknown) => void;
  onState: (handler: (payload: unknown) => void) => () => void;
  onControl: (handler: (payload: unknown) => void) => () => void;
}

export interface DesktopWindowBridge {
  label?: string;
  minimize?: () => Promise<void>;
  close?: () => Promise<void>;
  toggleMaximize?: () => Promise<void>;
  isMaximized?: () => Promise<boolean>;
  setFullscreen?: (fullscreen: boolean) => Promise<void>;
  isFullscreen?: () => Promise<boolean>;
  updateChrome?: (update: DesktopWindowChromeUpdate) => Promise<void>;
  onResized?: <TEvent = unknown>(
    handler: (event: TEvent) => void,
  ) => Promise<() => void> | (() => void);
  setBadgeCount?: (count?: number) => Promise<void>;
  onDragDropEvent?: <TEvent = unknown>(
    handler: (event: TEvent) => void,
  ) => Promise<() => void> | (() => void);
}

export interface DesktopWindowModuleBridge {
  activeDetachedTabs?: () => Promise<string[]>;
  prepareTabDrag?: (input: { route: string; token: string }) => Promise<void>;
  dropTab?: (input: {
    route: string;
    token: string;
    paneId: string;
    index: number;
  }) => Promise<void>;
  endTabDrag?: (token: string) => Promise<boolean>;
  transferTabs?: (input: {
    route: string;
    token: string;
    privateBrowserIds: string[];
  }) => Promise<void>;
  tabTransfersReady?: () => Promise<void>;
  acknowledgeTabs?: (input: { token: string; accepted: boolean }) => Promise<void>;
  openNew?: (options?: { pendingOpenProjectPath?: string | null }) => Promise<void>;
  detachedTabToken?: string | null;
  openDetachedTab?: (input: {
    route: string;
    token: string;
    privateBrowserId?: string;
  }) => Promise<void>;
  reattachTabs?: (input: {
    route: string;
    token: string;
    privateBrowserIds: string[];
  }) => Promise<void>;
  cancelDetachedTab?: (token: string) => Promise<void>;
  completeDetachedTab?: (token: string) => Promise<void>;
  getCurrentWindow?: () => DesktopWindowBridge;
}

export interface DesktopEventsBridge {
  on?: (event: string, handler: (payload: unknown) => void) => Promise<() => void> | (() => void);
}

export interface DesktopAgentNavigationBridge {
  ready?: () => Promise<PaseoInternalLinkTarget | { serverId: string; agentId: string } | null>;
}

export interface DesktopInvitationLinkBridge {
  ready?: () => Promise<string | null>;
}

export type DesktopBrowserShortcutEvent =
  | { browserId?: string; action: "focus-url" }
  | { browserId: string; action: "find" | "zoom-in" | "zoom-out" | "zoom-reset" }
  | { browserId: string; action: "new-tab" };

export interface DesktopBrowserNewTabRequestEvent {
  sourceBrowserId: string;
  url: string;
  profileId?: string;
  /** Middle or Ctrl click. */
  background?: true;
  /** A person's click or key press led to this window. */
  userInitiated?: true;
  /** The person chose "Open Link in New Tab". */
  inApp?: true;
}

export interface DesktopAttachedBrowserRegistration {
  partition: string;
  browserId: string;
  serverId: string;
  workspaceId: string;
  webContentsId: number;
}

export interface DesktopAutomationExecutionContext {
  serverId: string;
  uploadRoot: string | null;
}

export type DesktopBrowserProxyTarget =
  | {
      type: "directTcp";
      endpoint: string;
      useTls?: boolean;
    }
  | {
      type: "remoteSsh";
      host: string;
      sshPort?: number;
      daemonPort?: number;
    }
  | {
      type: "relay";
      serverId: string;
      relayEndpoint: string;
      useTls?: boolean;
      daemonPublicKeyB64: string;
      minimumSecurityMode?: "protected";
    };

export type DesktopBrowserProxyStatus = BrowserProxyStatus;

export type DesktopBrowserProxyStatusSnapshot = BrowserProxyStatusSnapshot;

export interface DesktopBrowserProxyTicketRequestEvent {
  requestId: string;
  serverId: string;
}

// Amble's browser-profile catalog (chain step 103). Amble's profiles bridge (`profiles`) still owns
// browser profiles; replacing it with this catalog is the browser-profiles follow-up.
export type BrowserProfileColor = IdentityColorName;

export interface BrowserProfileEntry {
  slug: string;
  name: string;
  color: BrowserProfileColor | null;
}

export interface BrowserProfileCatalogEntry {
  slug: string;
  name: string;
  color: BrowserProfileColor;
}

export type BrowserProfileMutationError = "duplicate" | "reserved" | "invalid" | "not_found" | "io";

export type BrowserProfileMutationResult =
  | { ok: true; profile: BrowserProfileCatalogEntry }
  | { ok: false; code: BrowserProfileMutationError };

export type BrowserProfileRemoveResult =
  | { ok: true }
  | { ok: false; code: "reserved" | "invalid" | "not_found" | "io" };

export type DesktopBrowserSignInInput = { webContentsId: number } & (
  | { action: "state" }
  | { action: "answer"; id: number; credentials: { username: string; password: string } | null }
  | { action: "accept-certificate"; site: string }
);

export interface DesktopBrowserSignInState {
  signIn: { id: number; origin: string; retry: boolean } | null;
  certificate: { site: string; url: string } | null;
}

export interface DesktopBrowserBridge {
  listProfiles?: () => Promise<BrowserProfileCatalogEntry[]>;
  createProfile?: (input: {
    name: string;
    color?: BrowserProfileColor;
  }) => Promise<BrowserProfileMutationResult>;
  renameProfile?: (input: {
    slug: string;
    name: string;
    color: BrowserProfileColor;
  }) => Promise<BrowserProfileMutationResult>;
  removeProfile?: (input: { slug: string }) => Promise<BrowserProfileRemoveResult>;
  profiles?: import("@/features/browser-access/browser-profiles").BrowserProfilesBridge;
  switchProfileGuest?: (
    input: import("@/features/browser-access/browser-profiles").BrowserProfileGuestSwitchRequest,
  ) => Promise<void>;
  setShortcutPolicy?: (input: BrowserKeyboardPolicy) => Promise<void>;
  /** HTTP sign-in and local certificates. Absent on older desktop apps. */
  signIn?: (input: DesktopBrowserSignInInput) => Promise<unknown>;
  readonly profilePartition?: string;
  registerAttachedBrowser?: (input: DesktopAttachedBrowserRegistration) => Promise<void>;
  onUserInteraction?: (
    listener: (input: { browserId: string; workspaceId: string }) => void,
  ) => () => void;
  unregisterWorkspaceBrowser?: (browserId: string) => Promise<void>;
  setWorkspaceActiveBrowser?: (input: {
    serverId: string;
    workspaceId: string;
    browserId: string | null;
  }) => Promise<void>;
  /** Absent on desktop hosts older than split-display emulation. */
  setDisplayFeature?: (input: {
    browserId: string;
    feature: {
      width: number;
      height: number;
      orientation: "vertical" | "horizontal";
      offset: number;
      maskLength: number;
    } | null;
  }) => Promise<{ ok: true } | { ok: false; code: string }>;
  /** Absent on desktop hosts older than device emulation: only the viewport size changes there. */
  setDeviceEmulation?: (input: {
    browserId: string;
    device: string | null;
    width: number;
    height: number;
    keepMetrics?: boolean;
  }) => Promise<{ ok: true } | { ok: false; code: string }>;
  focus?: (browserId: string) => Promise<boolean>;
  openDevTools?: (browserId: string) => Promise<unknown>;
  clearProfile?: (legacyBrowserIds: string[], hostServerIds?: string[]) => Promise<void>;
  ensureHostProxy?: (input: BrowserProxyEnsureInput) => Promise<DesktopBrowserProxyStatusSnapshot>;
  updateHostProxyTarget?: (input: { serverId: string; target: HostTransportSpec }) => Promise<void>;
  getHostProxyStatus?: (serverId: string) => Promise<DesktopBrowserProxyStatusSnapshot | null>;
  releaseHostProxy?: (serverId: string) => Promise<void>;
  deliverProxyTicket?: (input: {
    requestId: string;
    ticket?: string;
    error?: string;
  }) => Promise<void>;
  executeAutomationCommand?: (
    request: BrowserAutomationExecuteRequest,
    context: DesktopAutomationExecutionContext,
  ) => Promise<BrowserAutomationExecuteResponse["payload"]>;
  acknowledgeFocusGuard?: (input: { token: string; composing: boolean }) => void;
  /** Capture only the guest viewport, optionally cropped to `rect`. */
  captureElement?: (
    browserId: string,
    rect?: { x: number; y: number; width: number; height: number },
  ) => Promise<string | null>;
  /** Copy element text and/or an image to the system clipboard from main. */
  copyElement?: (payload: { text?: string; imageDataUrl?: string }) => Promise<boolean>;
}

export interface DesktopInvokeBridge {
  invoke?: (command: string, args?: Record<string, unknown>) => Promise<unknown>;
}

export interface DesktopStreamRelayStartInput {
  serverId: string;
  apps: import("@getpaseo/protocol/host-settings").RemoteDesktopStreamApp[];
  /** COMPAT(streamIce): added 2026-09-21; host-configured STUN/TURN servers. */
  iceServers?: import("@getpaseo/protocol/remote-desktop").StreamIceServer[];
}

export interface DesktopStreamRelayUpdateInput {
  apps: import("@getpaseo/protocol/host-settings").RemoteDesktopStreamApp[];
  iceServers?: import("@getpaseo/protocol/remote-desktop").StreamIceServer[];
}

/**
 * Electron main-process half of the remote-desktop host-engine bridge. The
 * renderer holds the authenticated daemon session, so it relays
 * `stream.engine.*` messages through this bridge; main owns capture and input.
 * Absent on desktop builds older than the engine wiring.
 */
export interface DesktopStreamRelayBridge {
  start(input: DesktopStreamRelayStartInput): Promise<unknown>;
  update(input: DesktopStreamRelayUpdateInput): Promise<unknown>;
  forward(message: unknown): Promise<unknown>;
  stop(): Promise<unknown>;
  /** COMPAT(streamRelayStatus): older desktop builds omit the liveness probe. */
  status?: () => Promise<{ active: boolean }>;
  onMessage?: (handler: (message: unknown) => void) => Promise<() => void> | (() => void);
}

/**
 * This computer's elevated-input device key, held by the desktop main process.
 * The private key never crosses; `signTranscript` accepts only a device session
 * transcript for an ephemeral key this window was issued.
 */
export interface DesktopElevatedViewerBridge {
  publicKey(): Promise<Uint8Array>;
  newEphemeral(): Promise<Uint8Array>;
  signTranscript(transcript: Uint8Array): Promise<Uint8Array>;
  ecdh(ephemeralPublic: Uint8Array, peerEphemeralPublic: Uint8Array): Promise<Uint8Array>;
  getPin(computerId: string): Promise<Uint8Array | null>;
  setPin(computerId: string, serviceKey: Uint8Array): Promise<void>;
}

/** Presence of the optional Windows elevated input service on this computer. */
export interface DesktopElevatedInputBridge {
  available(): Promise<{ available: boolean }>;
  /**
   * COMPAT(elevatedInputLevels): no build provides these yet. Settings shows
   * nothing unless both exist, so the service alone never adds a control that
   * cannot act.
   */
  devices?(): Promise<ElevatedInputDevice[]>;
  request?(
    deviceId: string,
    level: import("@getpaseo/protocol/desktop-permission-levels").DesktopPermissionLevel,
  ): Promise<ElevatedRequestResult>;
}

/** Windows one-time virtual display setup, run on this computer after the person asks. */
export type DesktopVirtualDisplaySetupResult =
  | { status: "done" }
  | { status: "cancelled" }
  | {
      status: "unsupported";
      reason: "platform" | "not-all-users-install";
      install?: "development" | "per-user";
    }
  | { status: "failed"; code: number | null };

export interface DesktopVirtualDisplayBridge {
  setup(): Promise<DesktopVirtualDisplaySetupResult>;
}

/** Local Electron no-capture preview peer; daemon retains session authority. */
export interface DesktopPreviewRtcBridge {
  start(input: { serverId: string }): Promise<unknown>;
  forward(message: unknown): Promise<unknown>;
  stop(): Promise<unknown>;
  status?: () => Promise<{ active: boolean }>;
  onMessage(handler: (message: unknown) => void): Promise<() => void> | (() => void);
}

export interface ClientPreviewOffer {
  serverId: string;
  daemonPublicKeyB64: string;
  relayEndpoint: string;
  relayUseTls: boolean;
}

export interface ClientPreviewBridge {
  authentication?(
    viewerId: string,
  ): import("@/features/mobile-viewer/preview-authentication").PreviewAuthenticationPort;
  viewerApps?(): Promise<{ selections: { workspaceId: string; scriptName: string }[] }>;
  selectViewerApp?(input: {
    workspaceId: string;
    scriptName: string;
    expectedScriptName: string | null;
    includeBuildVersions?: true;
  }): Promise<{ changed: boolean; viewers: number }>;
  lanState?(): Promise<PreviewLanState>;
  saveLan?(input: PreviewLanConfiguration): Promise<PreviewLanState>;
  hostState(input?: { includeBuildDownloads: true; includeBuildVersions?: true }): Promise<{
    buildDownloadsSupported?: true;
    targets: {
      workspaceId: string;
      scriptName: string;
      title: string;
      publishedBuild?: true;
      buildDownloads?: true;
      buildVersion?: { appId: string; releaseId?: string; createdAt?: string };
      available?: boolean;
    }[];
    devices: {
      id: string;
      label: string;
      pairedBy?: string;
      pairedAt?: number;
      lastSeenAt?: number;
      workspaceId: string;
      scriptName: string;
      desktopAccess?: boolean;
    }[];
  }>;
  desktopAccess?(input: { deviceId: string; enabled: boolean }): Promise<{ ok: boolean }>;
  desktopEligibility?(input: { connectionId: string }): Promise<{ enabled: boolean }>;
  approve(input: {
    workspaceId: string;
    scriptName: string;
    label: string;
  }): Promise<{ code: string; offer: ClientPreviewOffer }>;
  revoke(input: { deviceId: string }): Promise<void>;
  teamList?(input?: { includeBuildDownloads: true }): Promise<{
    buildDownloads?: Record<string, true>;
    teams: (Team & {
      memberCount: number;
      invitationActive: boolean;
      invitationExpiresAt: number | null;
    })[];
  }>;
  teamCreate?(
    input: import("@getpaseo/protocol/team-access").TeamCreateRequest,
  ): Promise<{ team: Team }>;
  teamInvitation?(input: {
    teamId: string;
  }): Promise<TeamInvitation & { offer: ClientPreviewOffer }>;
  teamMembers?(input: { teamId: string }): Promise<{ members: TeamMember[] }>;
  teamKick?(input: { teamId: string; deviceId: string }): Promise<{ ok: boolean }>;
  teamBan?(input: { teamId: string; deviceId: string }): Promise<{ ok: boolean }>;
  teamBans?(input: { teamId?: string }): Promise<{ bans: TeamBan[] }>;
  teamUnban?(input: { teamId?: string; publicKey: string }): Promise<{ ok: boolean }>;
  teamDelete?(input: { teamId: string }): Promise<{ ok: boolean }>;
  enroll(input: {
    code: string;
    offer: ClientPreviewOffer;
  }): Promise<{ connectionId: string; label: string }>;
  enrollTeam?(input: {
    code: string;
    offer: ClientPreviewOffer;
  }): Promise<{ connections: { connectionId: string; label: string }[] }>;
  connections(): Promise<{ connectionId: string; label: string }[]>;
  open(
    input:
      | {
          connectionId: string;
          browserId: string;
        }
      | {
          serverId: string;
          target: { workspaceId: string; scriptName: string };
          browserId: string;
        },
  ): Promise<{ viewerId: string; url: string; partition: string }>;
  close(input: { viewerId: string }): Promise<void>;
  state(input: { viewerId: string }): Promise<{
    state: "loading" | "ready" | "disconnected" | "revoked" | "error";
    code?: string;
    inactivityRoute?: "local" | "relay";
  }>;
}

export interface MarketplaceOffering {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly category: string;
  readonly status: "concept" | "listed";
  readonly features: readonly string[];
  /** Catalog entries are templates with a reviewed, hosted demo the app can embed. */
  readonly kind: "template";
  readonly previewUrl: string;
  readonly repositoryUrl?: string;
  readonly imageUrl?: string;
  readonly license: "MIT" | "MPL-2.0";
  readonly setupUrl?: string;
}

export interface MarketplaceCatalogStatus {
  readonly catalog: {
    readonly schemaVersion: 1;
    readonly revision: number;
    readonly offerings: readonly MarketplaceOffering[];
  };
  readonly source: "empty" | "remote";
  readonly refreshing: boolean;
  readonly checkedAt: string | null;
  readonly code: "MARKETPLACE_CATALOG_INVALID" | "MARKETPLACE_CATALOG_UNAVAILABLE" | null;
  readonly userMessage: string;
}

export interface ProviderInstallSnapshot {
  recipes: { id: string; label: string; version: string }[];
  job: {
    providerId: string;
    serverId: string;
    phase: "installing" | "activating" | "installed" | "cancelled" | "error";
    message: string;
    code: string | null;
    /** Sent only to clients that asked for the Node.js consent flow. */
    runtime?: {
      source: "checking" | "system" | "private" | "missing" | "too-old" | "unusable";
      nodeVersion?: string | null;
      npmVersion?: string | null;
      path?: string | null;
    };
    consent?: { kind: "node-install"; secondsLeft: number };
  } | null;
}
export type ProviderInstallRequest =
  | { action: "status" }
  | { action: "install"; providerId: string; serverId: string; consentCapable?: boolean }
  | { action: "cancel"; providerId: string; serverId: string }
  | {
      action: "consent";
      providerId: string;
      serverId: string;
      decision: "allow" | "deny";
    };

export interface MarketplaceBridge {
  get(): Promise<MarketplaceCatalogStatus>;
  refresh(): Promise<MarketplaceCatalogStatus>;
  installation?(
    input: { action: "status" | "cancel" } | { action: "install"; offeringId: string },
  ): Promise<MarketplaceInstallSnapshot>;
}

export interface MarketplaceInstallSnapshot {
  recipes: { offeringId: string; revision: string; license: string; summary: string }[];
  job: {
    id: string;
    offeringId: string;
    phase: "choosing" | "installing" | "installed" | "cancelled" | "error";
    message: string;
    code: string | null;
    projectPath?: string;
  } | null;
}

export interface AccountStatus {
  phase: "unconfigured" | "signed-out" | "signing-in" | "connected" | "unavailable";
  userId: string | null;
  email: string | null;
  provider?: "apple" | "google" | "github" | "email" | null;
  code: string | null;
  message: string;
}
export type AccountRequest =
  | { action: "status" | "refresh" | "signOut" | "cancelSignIn" }
  | { action: "signInWithProvider"; value: "github" | "google" | "apple" }
  | { action: "startEmail" | "verifyEmail"; value: string };

/** The V1 offer is monthly-only; the billing function rejects any other interval. */
export type BillingInterval = "month" | "year";
export type BillingAction =
  | "status"
  | "refresh"
  | "checkout"
  | "portal"
  | "upgrade"
  | "referral"
  | "redeem";
/**
 * The two server-owned self-serve tiers. Wire ids: `premium` is shown as Amble Premium and
 * `ai` as Amble Pro (a newer host may spell it `pro`; the app reads both).
 */
export type BillingTier = "premium" | "ai";
/** What a checkout may select. The retired `cloud` add-on is no longer a checkout target. */
export type BillingCheckoutTier = BillingTier | "business";
export type BillingCode =
  | "BILLING_SETUP_REQUIRED"
  | "BILLING_HOST_REQUIRED"
  | "BILLING_UNAVAILABLE"
  | "BILLING_BUSY"
  | "BILLING_MANAGE_EXISTING"
  | "BILLING_REQUEST_INVALID"
  | "BILLING_AI_UNAVAILABLE"
  | "BILLING_TIER_UNAVAILABLE"
  | "BILLING_ALREADY_SUBSCRIBED"
  | "BILLING_DOWNGRADE_NOT_ALLOWED"
  | "BILLING_CLOUD_INCLUDED"
  | "BILLING_FOUNDING_UNAVAILABLE"
  | "REFERRAL_INVALID"
  | "REFERRAL_SELF"
  | "REFERRAL_ALREADY_REDEEMED"
  | "REFERRAL_NOT_ELIGIBLE"
  | "ACCOUNT_AUTH_REQUIRED"
  | "ACCOUNT_SUSPENDED"
  | "ACCOUNT_SERVER_CONFLICT"
  | "ACCOUNT_UNAVAILABLE";

/**
 * The server-owned Premium -> Pro upgrade credit. Every amount is computed on the
 * server from the verified paid term and the configured prices, so a renderer can
 * show the credit but never choose or inflate it. `leftoverCents` is credit above
 * the Pro price; `leftoverPolicy` records that it is forfeited, because a one-time
 * discount cannot be carried past the invoice it reduces.
 */
export interface BillingUpgrade {
  readonly fromTier: BillingTier;
  readonly toTier: BillingTier;
  readonly priceCents: number;
  readonly creditCents: number;
  readonly amountDueCents: number;
  readonly leftoverCents: number;
  readonly remainingDays: number;
  readonly periodDays: number;
  readonly leftoverPolicy: "forfeited";
}

/** The founding price. `remaining` is null for someone who already holds it. */
export interface BillingFounding {
  readonly priceCents: number;
  readonly limit: number;
  readonly member: boolean;
  readonly remaining: number | null;
}

export interface BillingReferralRedemption {
  readonly status: "redeemed" | "applied" | "paid" | "void";
  readonly amountCents: number;
}

/**
 * Display-only referral progress. The per-reward amount and the counts come
 * from the server; the bridge never sends a friend's identity. Optional so a
 * bridge that predates referrals still parses.
 */
export interface BillingReferral {
  readonly code: string | null;
  readonly amountCents: number;
  /** Per-plan reward amounts; absent from a host that predates tier-aware referrals. Business has none. */
  readonly amountCentsByTier?: {
    readonly premium?: number | null;
    readonly ai?: number | null;
    readonly pro?: number | null;
    readonly business?: number | null;
  } | null;
  readonly friendsRedeemed: number;
  readonly friendsPaid: number;
  readonly creditGrantedCents: number;
  readonly creditPendingCents: number;
  readonly myRedemption: BillingReferralRedemption | null;
}

/**
 * Amble Cloud, reported beside (never inside) the plan tier. `included` means the held
 * Pro (or above) plan carries Cloud; `active` and `ending` describe a legacy separately-billed
 * add-on that is still running; `unavailable` means the server could not read the record.
 * `monthlyAmountCents` is read for compatibility and never offered: there is no add-on purchase.
 */
export type BillingCloudState = "none" | "active" | "ending" | "included" | "unavailable";
export interface BillingCloud {
  readonly state: BillingCloudState;
  /** COMPAT(cloudAddon): `ai` (or the newer `pro`) is the included entitlement; `addon` is legacy. */
  readonly source: "ai" | "pro" | "addon" | null;
  readonly monthlyAmountCents: number | null;
  readonly paidUntil: string | null;
  readonly cancelAtPeriodEnd: boolean;
  readonly overlap: boolean;
}

/**
 * Display-only billing projection. `tier` is the verified purchased tier from the
 * server, and `monthlyAmounts` is the display price per tier. No price id,
 * customer id or Stripe object crosses this interface. Both are optional so an
 * older bridge that does not send them still parses.
 */
export interface BillingStatus {
  /** The founding offer or membership; absent when the server reports neither. */
  readonly founding?: BillingFounding | null;
  /** What this account pays when that differs from the listed price (a retired yearly price). */
  readonly heldPriceCents?: number | null;
  readonly enabled: boolean;
  readonly status: string;
  readonly interval: BillingInterval | null;
  /** COMPAT(tierIds): `pro` is the newer spelling of `ai`; `enterprise` is contact-sales. */
  readonly tier?: BillingTier | "pro" | "business" | "enterprise" | "free" | null;
  readonly monthlyAmounts?: {
    readonly premium: number | null;
    readonly ai: number | null;
    readonly pro?: number | null;
  } | null;
  /** Yearly price in cents per tier; null when the yearly price is not configured. Optional for older hosts. */
  readonly annualAmounts?: {
    readonly premium?: number | null;
    readonly ai?: number | null;
    readonly pro?: number | null;
  } | null;
  /** Business per-seat prices and seat bounds; null when Business is not for sale. */
  readonly business?: {
    readonly monthlyCentsPerSeat?: number | null;
    readonly annualCentsPerSeat?: number | null;
    readonly minSeats?: number | null;
    readonly maxSeats?: number | null;
  } | null;
  /** Paid Business seat count of the account. */
  readonly seats?: number | null;
  readonly aiAvailable: boolean;
  readonly aiTier: boolean;
  /**
   * Period-end cancellation state. Optional so a bridge that predates the
   * cancellation surface still parses; absent means "no active cancellation".
   */
  readonly paidUntil?: string | null;
  readonly cancelAtPeriodEnd?: boolean;
  /**
   * The server-authored, client-safe explanation for a refusal. Optional so a
   * bridge that predates it still parses. Only the codes that carry an
   * actionable detail (a period-end date) are surfaced; other codes keep their
   * typed client message.
   */
  readonly message?: string | null;
  /** The server-owned upgrade credit, or null when an upgrade does not apply. */
  readonly upgrade?: BillingUpgrade | null;
  /** The caller's referral code and count-only progress, or null when absent. */
  readonly referral?: BillingReferral | null;
  /** Amble Cloud; optional so a bridge that predates it still parses. */
  readonly cloud?: BillingCloud | null;
  readonly code: BillingCode | null;
}

export interface AccountBillingRequest {
  readonly action: BillingAction;
  readonly interval?: BillingInterval;
  readonly tier?: BillingCheckoutTier;
  /** Whole seat count, only for a Business checkout. */
  readonly seats?: number;
  /** The friend's code, only for a redemption. */
  readonly code?: string;
  /** Checkout only: the card showed the founding price. */
  readonly founding?: true;
}

export interface AccountBridge {
  /** Account-owned cloud control; tokens and infrastructure configuration stay in Main. */
  cloudWorkspaces?(
    input: import("@getpaseo/protocol/cloud-workspaces").CloudWorkspaceBridgeRequest,
  ): Promise<unknown>;
  /** Account-owned standalone snapshots; no host credentials cross this operation. */
  conversationShares?(
    input: import("@getpaseo/protocol/conversation-shares").ConversationShareCommand,
  ): Promise<import("@getpaseo/protocol/conversation-shares").ConversationShareResult>;
  /** Account-owned read; credentials remain in the platform account authority. */
  usage?(): Promise<import("@getpaseo/protocol/account-usage").AccountUsage>;
  listSync?(
    input: import("@getpaseo/protocol/account-list-sync").AccountListSyncRequest,
  ): Promise<import("@getpaseo/protocol/account-list-sync").AccountListSyncResponse>;
  teamsPeople?(
    input: import("@getpaseo/protocol/account-teams").PeopleRequest,
  ): Promise<import("@getpaseo/protocol/account-teams").PeopleResponse>;
  teamProof?(input: {
    userId: string;
    context: import("@getpaseo/protocol/team-member").TeamProofContext;
    receipt: string;
  }): Promise<void>;
  organizations?(
    input: import("@getpaseo/protocol/account-organizations").OrganizationRequest,
  ): Promise<import("@getpaseo/protocol/account-organizations").OrganizationResponse>;
  request(input: AccountRequest): Promise<AccountStatus>;
  /**
   * Optional: the Electron main process exchanges a password credential with
   * Auth once. The bounded input crosses IPC; the password is never persisted,
   * logged or returned in status.
   */
  signInWithPassword?(input: { email: string; password: string }): Promise<AccountStatus>;
  deletion?(input: AccountDeletionRequest): Promise<AccountDeletionResult>;
  directory?(input: HostDirectoryReadRequest): Promise<HostDirectoryStatus>;
  /** Optional: only the Electron main process can reach the billing function. */
  billing?(input: AccountBillingRequest): Promise<BillingStatus>;
}

export interface StoreRecipientDisclosure {
  purpose: "catalog" | "completion" | "screening";
  id: string;
  provider: string;
  model: string;
  origin: string;
  vendor: string;
  disclosureVersion: string;
  dataLabel: string;
  granted: boolean;
}

export interface DesktopShortcutStatus {
  accelerator: string | null;
  /** False when another application holds the keys. */
  registered: boolean;
}

export interface DesktopScreenAskPickerState {
  /** The providers and models that can answer about the screen. */
  targets: { provider: string; providerLabel: string; models: { id: string; label: string }[] }[];
  provider: string | null;
  model: string | null;
  thinkingOptionId: string | null;
  /** The host takes a reasoning effort. */
  effort: boolean;
}

export interface DesktopScreenAskPickerBridge {
  ready(): Promise<DesktopScreenAskPickerState>;
  act(
    action:
      | { type: "choose"; provider: string; model: string; thinkingOptionId: string | null }
      | { type: "done" },
  ): Promise<void>;
  onState(listener: (state: DesktopScreenAskPickerState) => void): () => void;
}

export interface DesktopQuickAskBridge {
  isQuickAskWindow: boolean;
  status: () => Promise<DesktopShortcutStatus>;
  setShortcut: (
    accelerator: string | null,
  ) => Promise<DesktopShortcutStatus & { accepted: boolean }>;
  captureShortcut: (capturing: boolean) => Promise<void>;
  /** Opens Quick Ask aimed at one Bot's existing chat (pet ask). */
  askBot?: (botId: string, botTitle?: string) => Promise<void>;
  submit: (text: string) => Promise<void>;
  hide: () => Promise<void>;
  take: () => Promise<string | null>;
  /** Takes a pet-asked question aimed at a Bot, instead of a new chat. */
  takeBotAsk?: () => Promise<{ text: string; botId: string; botTitle?: string } | null>;
  onShown: (handler: (payload?: { botTitle?: string }) => void) => () => void;
}

export interface DesktopHostBridge {
  /** Absent before the desktop app that added it. See app/docs/decisions/isolated-plugin-frame.md. */
  isolatedFrame?: {
    create(
      html: string,
      options?: { network?: boolean },
    ): Promise<{ url: string; partition: string } | null>;
    release(url: string): Promise<void>;
  };
  quickAsk?: DesktopQuickAskBridge;
  /** Present only in the model picker window of "Ask about your screen". */
  screenAskPicker?: DesktopScreenAskPickerBridge;
  recipientConsent?: (
    input:
      | { action: "list" }
      | {
          action: "decide";
          id: string;
          granted: boolean;
          disclosureVersion: string;
        },
  ) => Promise<StoreRecipientDisclosure[]>;
  fileDownloads?: (input: unknown) => Promise<unknown>;
  /** Local completed-save IDs only; this bridge never accepts a host filesystem path. */
  fileDownloadActions?: (input: { action: "open" | "reveal"; id: string }) => Promise<void>;
  fileMedia?: (input: unknown) => Promise<unknown>;
  onFileMediaRead?: (
    callback: (event: { id: string; requestId: string; offset: number; length: number }) => void,
  ) => () => void;
  account?: AccountBridge;
  safetyReporting?: { request(input: SafetyReportRequest): Promise<SafetyReportResult> };
  network?: {
    discoverHosts: () => Promise<unknown>;
    /**
     * Optional incremental search: Main streams each parsed snapshot while the
     * search runs, so results appear before the six-second scan deadline. A
     * bridge that predates it falls back to the request/response result.
     */
    startDiscovery?: () => Promise<void>;
    onDiscoveryUpdate?: (handler: (hosts: unknown) => void) => () => void;
    stopDiscovery: () => Promise<void>;
    /**
     * Optional Wake-on-LAN send from the Electron main process, which owns the
     * Node UDP sockets and expands the destinations. A bridge that predates it
     * leaves host wake unavailable on the desktop; native clients use the
     * `AmbleWake` module instead.
     */
    sendWake?: (mac: string, destinations: readonly string[]) => Promise<void>;
  };
  remoteOwner?: {
    manageHost?(
      input:
        | {
            serverId: string;
            action: "list";
            includePairingFacts?: boolean;
            includeToggles?: boolean;
            includePermissions?: boolean;
            includeConnectedAccounts?: boolean;
          }
        | {
            serverId: string;
            action: "set-permissions";
            principalId: string;
            permissions: string[];
            connectedAccounts?: boolean;
          }
        | {
            serverId: string;
            action: "approve";
            label: string;
            toggles?: string[];
            // COMPAT(deviceInvitationPermissions): sent only to a host that advertises it.
            permissions?: string[];
          }
        | { serverId: string; action: "permissions" }
        | { serverId: string; action: "set-toggles"; principalId: string; toggles: string[] }
        | { serverId: string; action: "desktop-access"; principalId: string; enabled: boolean }
        | { serverId: string; action: "revoke"; principalId: string; kind: "owner" | "user" },
    ): Promise<import("@getpaseo/protocol/remote-access").OwnerManagementResponse>;
    updateSavedPairings?(input?: {
      blockedSenders: { serverId: string; daemonPublicKeyB64?: string }[];
    }): Promise<void>;
    lanState?(): Promise<OwnerLanState>;
    saveLan?(input: OwnerLanConfig): Promise<OwnerLanState>;
    saveOverlay?(input: { enabled: boolean }): Promise<OwnerLanState>;
    lanPin?(): Promise<OwnerLanOffer>;
    prepareNearby?(): Promise<import("@getpaseo/protocol/owner-lan").OwnerEnrollmentInvitation>;
    nearbyState?(input: {
      code: string;
    }): Promise<import("@getpaseo/protocol/owner-nearby").OwnerNearbyState>;
    requestDirect?(input: { baseUrl: string }): Promise<void>;
    requestNearby?(input: { baseUrl: string }): Promise<void>;
    verifyNearby?(input: {
      baseUrl: string;
      code: string;
    }): Promise<import("@getpaseo/protocol/owner-lan").OwnerEnrollmentInvitation>;
    hostState(): Promise<{
      serverId: string;
      permissions: DaemonPermission[];
      principals: Array<{
        id: string;
        label: string;
        permissions: DaemonPermission[];
        pairedBy?: string;
        pairedAt?: number;
        lastSeenAt?: number;
        /** Explicit per-device wake opt-in; absent means off. */
        wakeOnLan?: boolean;
        /** Set for a limited device (ADR-0426). */
        toggles?: string[];
      }>;
    }>;
    approve(
      input:
        | { label?: string; permissions: DaemonPermission[] }
        | { label?: string; toggles: string[] },
    ): Promise<OwnerInvitation>;
    /** Absent on a bridge that predates limited devices. */
    setToggles?(input: { principalId: string; toggles: string[] }): Promise<unknown>;
    setPermissions?(input: {
      principalId: string;
      permissions: string[];
      connectedAccounts?: boolean;
    }): Promise<unknown>;
    revoke(input: { principalId: string }): Promise<unknown>;
    /** Owner-authorized per-device wake opt-in; host-local route only. */
    setWake?(input: { principalId: string; enabled: boolean }): Promise<{ ok: boolean }>;
    lockedHost?(input?: { enabled: boolean } | { desktopEnabled: boolean }): Promise<{
      enabled: boolean;
      desktopEnabled?: boolean;
      locked: boolean;
      observedAt: number | null;
    }>;
    /** Host-owned "disconnect from the web" relay gate; host-local route only. */
    webAccess?(input?: { enabled: boolean }): Promise<{ enabled: boolean }>;
    browserAccess?(input?: {
      mode: "all" | "listed";
      grants: Array<{ kind: "agent" | "workspace"; id: string }>;
    }): Promise<{
      mode: "all" | "listed";
      grants: Array<{ kind: "agent" | "workspace"; id: string }>;
    }>;
    /** How much the browser asks before an agent's press; host-local route only. */
    browserPressGuard?(
      input?: import("@/features/browser-access/browser-press-guard/model").BrowserPressGuardChange,
    ): Promise<
      import("@/features/browser-access/browser-press-guard/model").BrowserPressGuardSettings
    >;
    computerUse?(input?: {
      enabled: boolean;
      appAllowlist?: string[];
      ambleControl?: { enabled: boolean; mode: "ask" | "allowed_apps"; bots?: boolean };
    }): Promise<{
      enabled: boolean;
      appAllowlist: string[];
      ambleControl?: { enabled: boolean; mode: "ask" | "allowed_apps"; bots?: boolean };
      helperInstalled: boolean;
      supported: boolean;
      minimumMacosVersion?: string;
    }>;
    /** Installed applications on this computer, for browsing the allowlist. */
    computerUseApps?(): Promise<{ apps: string[] }>;
    /** Talk, it clicks; host-local route, desktop only. */
    computerUseTalk?(
      input:
        | { action: "request"; command: string; app: string; mode: "dry-run" | "live" }
        | { action: "confirm"; token: string; approve: boolean }
        | { action: "stop" },
    ): Promise<import("@/features/safety/computer-use/talk-types").TalkResponse>;
    publicLinks?(input?: {
      action: "enable" | "copy" | "stop";
      workspaceId: string;
      scriptName: string;
      expiresAt?: number | null;
    }): Promise<{
      services?: Array<{
        workspaceId: string;
        scriptName: string;
        enabled: boolean;
        expiresAt: number | null;
      }>;
      previouslyPublic?: string[];
      disabledReason?: "service_proxy_listener_required" | "daemon_password_required" | null;
      enabled?: boolean;
      url?: string;
    }>;
    enroll(
      input: OwnerEnrollmentInvitation,
    ): Promise<{ serverId: string; label: string; offer: OwnerConnectionOffer }>;
    /**
     * Account-scoped admission of a host that bound this account as owner. The
     * renderer only names the offer; Main supplies the bearer, so no token crosses
     * this bridge.
     */
    enrollAccount?(input: { offer: OwnerConnectionOffer }): Promise<{
      serverId: string;
      label: string;
      offer: OwnerConnectionOffer;
      relayOffer: RemoteOffer | null;
    }>;
    connections(): Promise<
      Array<{
        serverId: string;
        label: string;
        offer: OwnerConnectionOffer;
        accountPaired?: boolean;
      }>
    >;
    /** Self-remove a saved pairing: revoke this device on the host, then forget it locally. */
    forgetHost?(input: { serverId: string }): Promise<unknown>;
  };
  platform?: string;
  /** Immutable edition supplied by the installed main/preload; absent on direct builds. */
  readonly distribution?: "direct" | "mac-app-store-host";
  deviceName?: string;
  osVersion?: string;
  windowChromeMode?: string;
  /**
   * The version of the installed desktop app, read by the preload from Electron's
   * app metadata. The bundled `amble-version.json` is only as current as the last
   * renderer export, so the installed value is the only trustworthy desktop
   * identity; the bundled daemon reports the same value.
   */
  appVersion?: string | null;
  browserHostLabel?: string;
  browserHostInstanceId?: string;
  invoke?: DesktopInvokeBridge["invoke"];
  getPendingOpenProject?: () => Promise<string | null>;
  agentNavigation?: DesktopAgentNavigationBridge;
  invitationLink?: DesktopInvitationLinkBridge;
  events?: DesktopEventsBridge;
  window?: DesktopWindowModuleBridge;
  /** The pop-out pet window (desktop app only). */
  petOverlay?: DesktopPetOverlayBridge;
  /** The floating live card window (desktop app only). */
  floatingLiveCard?: DesktopFloatingLiveCardBridge;
  /** Work on this computer (#16), desktop app only. */
  workOnThisComputer?: DesktopWorkOnThisComputerBridge;
  dialog?: DesktopDialogBridge;
  notification?: DesktopNotificationBridge;
  opener?: DesktopOpenerBridge;
  editor?: DesktopEditorBridge;
  webUtils?: DesktopWebUtilsBridge;
  menu?: DesktopMenuBridge;
  browser?: DesktopBrowserBridge;
  marketplace?: MarketplaceBridge;
  extensions?: {
    vscodium(input: {
      action: "get" | "install" | "cancel" | "open" | "stop" | "remove";
    }): Promise<{
      id: "vscodium";
      version: string;
      phase:
        | "checking"
        | "available"
        | "confirming"
        | "downloading"
        | "verifying"
        | "installed"
        | "starting"
        | "running"
        | "stopping"
        | "removing"
        | "unsupported"
        | "failed";
      installed: boolean;
      downloadedBytes: number;
      downloadBytes: number | null;
      code?: string;
    }>;
    /** Views an IDE on another computer; the main process holds that pairing. */
    vscodiumRemote?(input: {
      action: "open" | "state" | "frame" | "input" | "close";
      serverId?: string;
      workspaceId?: string;
      width?: number;
      height?: number;
      viewerId?: string;
      event?: unknown;
    }): Promise<{ ok: true; value?: unknown } | { ok: false; code: string }>;
    /** The embedded IDE page: starts the same reviewed engine without a window. */
    vscodiumView?(input: {
      action: "get" | "open" | "stop";
      folder?: string;
      filePath?: string;
      lineStart?: number;
      columnStart?: number;
    }): Promise<{
      installed: boolean;
      running: boolean;
      origin?: string;
      partition?: string;
      url?: string;
      code?: string;
    }>;
  };
  rendererDiagnostics?: { sample(sample: unknown): void };
  providerInstallation?: (input: ProviderInstallRequest) => Promise<ProviderInstallSnapshot>;
  clientPreview?: ClientPreviewBridge;
  streamRelay?: DesktopStreamRelayBridge;
  /** COMPAT(elevatedInput): absent on older desktop builds. */
  elevatedInput?: DesktopElevatedInputBridge;
  /** COMPAT(elevatedInput): this computer as a viewing device. Absent on older builds and in browsers. */
  elevatedViewer?: DesktopElevatedViewerBridge;
  /** COMPAT(virtualDisplaySetup): older desktop builds omit it. */
  virtualDisplay?: DesktopVirtualDisplayBridge;
  previewRtc?: DesktopPreviewRtcBridge;
}

declare global {
  interface Window {
    ambleDesktop?: DesktopHostBridge;
    /** Compatibility with older installed desktop preloads. */
    paseoDesktop?: DesktopHostBridge;
  }
}

export function getDesktopHost(): DesktopHostBridge | null {
  if (Platform.OS !== "web") {
    return null;
  }
  return getElectronHost();
}

export function isElectronRuntime(): boolean {
  return getDesktopHost() !== null;
}

export function getInstalledDesktopAppVersion(): string | null {
  const version = getDesktopHost()?.appVersion?.trim();
  return version && version.length > 0 ? version : null;
}

export function isElectronRuntimeMac(): boolean {
  if (!isElectronRuntime()) {
    return false;
  }
  if (typeof navigator === "undefined") {
    return false;
  }
  const hostPlatform = getDesktopHost()?.platform?.toLowerCase();
  if (hostPlatform === "darwin" || hostPlatform === "mac" || hostPlatform === "macos") {
    return true;
  }
  const ua = navigator.userAgent;
  return ua.includes("Mac OS") || ua.includes("Macintosh");
}

export function getDesktopWindowChromeMode(): DesktopWindowChromeMode | null {
  const host = getDesktopHost();
  if (!host) return null;
  const mode = host.windowChromeMode;
  if (mode === "native-mac" || mode === "custom-windows" || mode === "custom-linux") {
    return mode;
  }
  // COMPAT(windowChromeMode): added in v0.5.3; remove after 2026-11-25.
  if (isElectronRuntimeMac()) return "native-mac";
  if (host.platform?.toLowerCase() === "linux") return "custom-linux";
  return "custom-windows";
}
