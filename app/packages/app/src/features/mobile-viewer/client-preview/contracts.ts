import type { PreviewDiagnosticEntry } from "@getpaseo/protocol/client-preview";

export interface PreviewPresentationOptions {
  expanded?: boolean;
  /** A page under the admitted app origin; never a host URL or port. */
  initialPath?: string;
  /** Explicit developer selection may replace the current developer viewer. */
  replaceExisting?: boolean;
}

export interface PreviewWorkspaceRequest {
  expanded?: boolean;
  serverId: string;
  workspaceId: string;
  action: "library" | "agent" | "tools" | "screenshot" | "capture";
  imageDataUrl?: string;
}

/**
 * Bounds for the in-viewer Library payload. Native applies the same numbers, so a payload
 * rejected here is rejected there for the same reason instead of silently truncating.
 */
export const PREVIEW_QUICK_ACCESS_LIMITS = {
  projects: 24,
  nameLength: 80,
} as const;

export interface PreviewQuickAccessProject {
  serverId: string;
  workspaceId: string;
  name: string;
  running: boolean;
  current: boolean;
}

/** Display-only data for the in-viewer Library overlay. Never carries credentials, paths or source. */
export interface PreviewQuickAccessPayload {
  projects: PreviewQuickAccessProject[];
  activity?: {
    serverId: string;
    workspaceId: string;
    state: "working" | "finished" | "needs-input" | "error";
  };
}

export type PreviewQuickAccessAction =
  | { action: "open-project"; serverId: string; workspaceId: string }
  | { action: "refresh" };

export type ClientPreviewOffer = import("@getpaseo/protocol/client-preview").PreviewOffer;
export type PreviewTeam = import("@getpaseo/protocol/team-access").Team;
export type PreviewTeamMember = import("@getpaseo/protocol/team-access").TeamMember;
export type PreviewTeamInvitation = import("@getpaseo/protocol/team-access").TeamInvitation;
export type PreviewTeamBan = import("@getpaseo/protocol/team-access").TeamBan;

export type PreviewLanConfiguration =
  | { enabled: false }
  | { enabled: true; interfaceName: string; address: string; port: number };
export interface PreviewLanState {
  saved: PreviewLanConfiguration;
  effective: { interfaceName: string; address: string; port?: number } | null;
  choices: { interfaceName: string; address: string }[];
  locked: boolean;
  active: boolean;
  restartRequired: boolean;
  code?: string;
}

/**
 * Bounded result of an app-only account-grant sync. Counts and a diagnostic code
 * only; it never carries a credential, an account id or raw transport text.
 */
export interface PreviewAccountGrantSync {
  /** Saved connections whose original grant was associated with the account. */
  associated: number;
  /** Host-issued app credentials stored for this device. */
  grants: number;
  /** Hosts or grants the host refused; each is a bounded failure on the host. */
  failures: number;
  /** Bounded reason the run could not attempt restoration, else null. */
  code: string | null;
}

export interface ClientPreviewBridge {
  /** Device-local recipient controls; never host management or a network grant. */
  senderSafety?(connectionId: string): Promise<{ serverId: string; blocked: boolean } | null>;
  setSenderBlocked?(input: { connectionId: string; blocked: boolean }): Promise<void>;
  onSafetyChanged?(listener: () => void): () => void;
  /** Saved app enrollment, removal or account restoration completed; no credentials in events. */
  onConnectionsChanged?(listener: () => void): () => void;
  blockedSenders?(): Promise<{ serverId: string; label: string }[]>;
  unblockSender?(serverId: string, daemonPublicKeyB64?: string): Promise<void>;
  closeSharedConnection?(connectionId: string): Promise<void>;
  /** Device-local interaction with the exact private native viewer, never status polling. */
  onViewerInteraction?(listener: (viewerId: string) => void): () => void;
  /** Display-only icon for this exact saved app grant. Never grants project access. */
  appIcon?(input: {
    connectionId: string;
  }): Promise<import("@getpaseo/protocol/preview-app-icon").PreviewAppIcon | null>;
  /** Host-owner only; app-only clients never call or receive this operation. */
  desktopAccess?(input: { deviceId: string; enabled: boolean }): Promise<{ ok: boolean }>;
  /** Exact saved viewer grant and current host policy, checked by Electron main. */
  desktopEligibility?(input: { connectionId: string }): Promise<{ enabled: boolean }>;
  simulatorOpen?(
    input:
      | { viewerId: string; connectionId: string }
      | {
          viewerId: string;
          serverId: string;
          target: import("@getpaseo/protocol/native-preview").NativePreviewShare;
          includeIdleSettings?: true;
        },
  ): Promise<{
    binding: import("@getpaseo/protocol/native-preview").NativePreviewBinding;
    viewport: { width: number; height: number };
    idleDeadlineAt?: number;
    inactivityRoute?: "local" | "relay";
    idleSettings?: import("@getpaseo/protocol/preview-idle").PreviewIdleSettings;
    /** The host can stream this target; `simulatorStream` carries it. */
    video?: true;
    /** The route the viewer's connection actually took. */
    route?: "local" | "lan" | "overlay" | "relay";
  }>;
  /** Live video for an open viewer. Returns the stop function. */
  simulatorStream?(
    input: { viewerId: string; maxDimension?: number },
    listener: import("@getpaseo/client/native-preview").NativeSimulatorStreamListener,
  ): () => void;
  /** Whether a route preferred over the current one answers now. */
  simulatorProbeRoute?(input: { viewerId: string }): Promise<boolean>;
  /** In-process browser media only; never serialized through Electron IPC. */
  simulatorVideoStream?(input: { viewerId: string }): MediaStream | null;
  simulatorOnVideoStream?(
    input: { viewerId: string },
    listener: (stream: MediaStream | null) => void,
  ): () => void;
  simulatorCapture?(input: {
    viewerId: string;
    width: number;
    height: number;
  }): Promise<Uint8Array>;
  simulatorInput?(input: {
    viewerId: string;
    input: import("@getpaseo/protocol/native-preview").NativePreviewInput;
  }): Promise<{ idleDeadlineAt?: number }>;
  simulatorKeepRunning?(input: { viewerId: string }): Promise<{ idleDeadlineAt: number }>;
  simulatorIdleStatus?(input: { viewerId: string }): Promise<{
    idleSettings: import("@getpaseo/protocol/preview-idle").PreviewIdleSettings;
    idleDeadlineAt?: number;
  }>;
  simulatorClose?(input: { viewerId: string }): Promise<void>;
  updateSavedPairings?(input?: {
    blockedSenders: { serverId: string; daemonPublicKeyB64?: string }[];
  }): Promise<void>;
  /** Device-local removal of one manually saved App-only record, never host revocation. */
  forgetConnection?(connectionId: string): Promise<void>;
  /**
   * Associate saved app-only grants with the signed-in account and store the
   * host-issued credentials the live account decision allows. Absent on
   * platforms with no account bearer in the client (browser, Electron), where
   * app-only restoration is honestly unavailable.
   */
  syncAccountGrants?(input?: { serverId: string }): Promise<PreviewAccountGrantSync>;
  lanState?(): Promise<PreviewLanState>;
  saveLan?(input: PreviewLanConfiguration): Promise<PreviewLanState>;
  presentWorkspace?(
    workspace: { serverId: string; workspaceId: string },
    options?: PreviewPresentationOptions,
  ): Promise<boolean>;
  present?(
    remote: { serverId: string; workspaceId: string; scriptName: string },
    options?: PreviewPresentationOptions,
  ): Promise<boolean>;
  onWorkspaceRequest?(listener: (request: PreviewWorkspaceRequest) => void): () => void;
  /**
   * Ask the admitted native viewer for a viewport capture. Resolves false when the
   * platform has no capture path, so callers can hide the action instead of failing.
   */
  capture?(): Promise<boolean>;
  /** True when this platform has a capture path at all, regardless of open viewers. */
  canCapture?(): boolean;
  /** Recent runtime warnings and errors for the admitted viewer, oldest first. */
  previewDiagnostics?(): readonly PreviewDiagnosticEntry[];
  onDiagnostic?(listener: (entry: PreviewDiagnosticEntry) => void): () => void;
  /** Developer-only bounded display payload for the in-viewer Library overlay. */
  updateQuickAccess?(payload: PreviewQuickAccessPayload): void;
  onQuickAccessAction?(listener: (action: PreviewQuickAccessAction) => void): () => void;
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
    nativeTargets?: {
      workspaceId: string;
      scriptName: string;
      projectId: string;
      targetId: string;
      title: string;
    }[];
    devices: {
      id: string;
      label: string;
      workspaceId: string;
      scriptName: string;
      pairedBy?: string;
      pairedAt?: number;
      lastSeenAt?: number;
      desktopAccess?: boolean;
    }[];
  }>;
  viewerApps?(): Promise<{ selections: { workspaceId: string; scriptName: string }[] }>;
  selectViewerApp?(input: {
    workspaceId: string;
    scriptName: string;
    expectedScriptName: string | null;
    includeBuildVersions?: true;
  }): Promise<{ changed: boolean; viewers: number }>;
  approve(input: {
    workspaceId: string;
    scriptName: string;
    label: string;
    nativeScope?: import("@getpaseo/protocol/native-preview").NativePreviewGrantScope;
    /**
     * The single stream source this share may be viewed through, chosen by the
     * owner. Absent means web-service viewing only, which renders on the host's
     * own machine and nowhere else. The host validates the id against its
     * configured sources, so a stale choice is refused rather than granted.
     */
    streamScope?: import("@getpaseo/protocol/client-preview").PreviewStreamScope;
  }): Promise<{ code: string; offer: ClientPreviewOffer }>;
  /** Host-configured stream sources a share may point at. */
  streamSources?(): Promise<readonly { id: string; displayLabel?: string }[]>;
  revoke(input: { deviceId: string }): Promise<void>;
  teamList?(input?: { includeBuildDownloads: true }): Promise<{
    buildDownloads?: Record<string, true>;
    teams: (PreviewTeam & {
      memberCount: number;
      invitationActive: boolean;
      invitationExpiresAt: number | null;
    })[];
  }>;
  teamCreate?(
    input: import("@getpaseo/protocol/team-access").TeamCreateRequest,
  ): Promise<{ team: PreviewTeam }>;
  teamInvitation?(input: {
    teamId: string;
  }): Promise<PreviewTeamInvitation & { offer: ClientPreviewOffer }>;
  teamMembers?(input: { teamId: string }): Promise<{ members: PreviewTeamMember[] }>;
  teamKick?(input: { teamId: string; deviceId: string }): Promise<{ ok: boolean }>;
  teamBan?(input: { teamId: string; deviceId: string }): Promise<{ ok: boolean }>;
  teamBans?(input: { teamId?: string }): Promise<{ bans: PreviewTeamBan[] }>;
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
  connections(): Promise<
    {
      connectionId: string;
      label: string;
      /** Display eligibility only; the Forget owner independently checks the saved record. */
      appOnly?: true;
      /** Saved sender id plus the public key pinned by the encrypted handshake. */
      serverId?: string;
      daemonPublicKeyB64?: string;
      blocked?: true;
      icon?: import("@getpaseo/protocol/preview-app-icon").PreviewAppIcon | null;
      nativePreview?: import("@getpaseo/protocol/native-preview").NativePreviewShare;
    }[]
  >;
  open(input: {
    connectionId: string;
    browserId: string;
    expanded?: boolean;
    replaceExisting?: boolean;
    initialPath?: string;
    remote?: { serverId: string; workspaceId: string; scriptName: string };
  }): Promise<{ viewerId: string; url: string; partition: string }>;
  close(input: { viewerId: string }): Promise<void>;
  /**
   * Close the retained viewer when it belongs to `serverId` (any viewer when
   * omitted). Selection changes use this; host authorization is separate.
   */
  closeActive?(input?: { serverId?: string }): Promise<void>;
  state(input: { viewerId: string }): Promise<{
    state: "loading" | "ready" | "disconnected" | "revoked" | "error";
    code?: string;
    idleDeadlineAt?: number;
    idleStopFailed?: boolean;
    inactivityRoute?: "local" | "relay";
    idleSettings?: import("@getpaseo/protocol/preview-idle").PreviewIdleSettings;
  }>;
  keepRunning?(input: { viewerId: string }): Promise<{ idleDeadlineAt: number }>;
  authentication?(
    viewerId: string,
  ):
    | import("@/features/mobile-viewer/preview-authentication").PreviewAuthenticationPort
    | undefined;
  attachFrame?(input: { viewerId: string; frame: HTMLIFrameElement | null }): void;
}

/** Native presentation needs no enrollment, web viewer or host-management facade. */
export type NativeSimulatorBridge = Pick<
  ClientPreviewBridge,
  | "simulatorOpen"
  | "simulatorCapture"
  | "simulatorInput"
  | "simulatorClose"
  | "simulatorKeepRunning"
  | "simulatorIdleStatus"
  | "simulatorVideoStream"
  | "simulatorOnVideoStream"
  | "simulatorStream"
  | "simulatorProbeRoute"
>;
