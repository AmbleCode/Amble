// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { contextBridge, ipcRenderer, webUtils } from "electron";
import type { BrowserKeyboardPolicy } from "./features/browser-access/browser-keyboard/index.js";
import type {
  BrowserProfilesRequest,
  BrowserProfileGuestSwitchRequest,
} from "./features/browser-access/browser-profiles/index.js";
import type {
  BrowserProxyEnsureInput,
  BrowserProxyStatusSnapshot,
} from "@getpaseo/protocol/browser-proxy-status";
import type { HostTransportSpec } from "@getpaseo/protocol/host-target";
import type { PaseoInternalLinkTarget } from "@getpaseo/protocol/internal-link";
import type { DesktopWindowChromeMode } from "./window/chrome.js";

// This preload runs in Electron's sandbox and is tsc-compiled (not bundled), so it MUST
// NOT emit any runtime module load other than "electron" — a require() of a local or
// third-party module throws and aborts the preload before exposeInMainWorld runs, leaving
// window.paseoDesktop undefined (the 0.1.108 regression, #2103). Keep this literal in sync
// with PASEO_BROWSER_PROFILE_PARTITION in features/browser-partition.ts; preload-sandbox.test.ts
// guards both the no-local-import rule and this drift. Type-only imports are fine (erased at emit).
const PASEO_BROWSER_PROFILE_PARTITION = "persist:paseo-browser";

// Inlined rather than imported: see product-identity.ts and the drift test.
const APP_VERSION_ARGUMENT_PREFIX = "--amble-app-version=";
const DETACHED_TAB_ARGUMENT_PREFIX = "--paseo-detached-tab=";
const PET_OVERLAY_ARGUMENT = "--amble-pet-overlay";
// Inlined from features/navigation/background for the same reason.
const QUICK_ASK_ARGUMENT = "--amble-quick-ask";
const SCREEN_ASK_PICKER_ARGUMENT = "--amble-screen-ask-picker";

type EventHandler = (payload: unknown) => void;

function readArgValue(prefix: string): string | undefined {
  return process.argv.find((argument) => argument.startsWith(prefix))?.slice(prefix.length);
}

function readInstalledAppVersion(): string | null {
  const value = readArgValue(APP_VERSION_ARGUMENT_PREFIX)?.trim();
  return value && value.length > 0 ? value : null;
}

function readWindowChromeMode(): DesktopWindowChromeMode {
  const prefix = "--paseo-window-chrome-mode=";
  const value = process.argv.find((argument) => argument.startsWith(prefix))?.slice(prefix.length);
  if (value === "native-mac" || value === "custom-windows" || value === "custom-linux") {
    return value;
  }
  // COMPAT(windowChromeMode): added in v0.5.3; remove after 2026-11-25.
  if (process.platform === "darwin") return "native-mac";
  return process.platform === "linux" ? "custom-linux" : "custom-windows";
}

interface AttachedBrowserRegistration {
  partition: string;
  browserId: string;
  serverId: string;
  workspaceId: string;
  webContentsId: number;
}

const desktopBridge = {
  recipientConsent: (input: unknown) => ipcRenderer.invoke("lyre:store-recipient-consent", input),
  distribution: process.argv.includes("--amble-host-edition=mac-app-store-host")
    ? ("mac-app-store-host" as const)
    : ("direct" as const),
  appVersion: readInstalledAppVersion(),
  fileDownloads: (input: unknown) => ipcRenderer.invoke("lyre:file-download", input),
  fileDownloadActions: (input: { action: "open" | "reveal"; id: string }) =>
    ipcRenderer.invoke("lyre:file-download-action", input),
  fileMedia: (input: unknown) => ipcRenderer.invoke("lyre:file-media", input),
  onFileMediaRead: (
    callback: (event: { id: string; requestId: string; offset: number; length: number }) => void,
  ) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: { id: string; requestId: string; offset: number; length: number },
    ) => callback(payload);
    ipcRenderer.on("lyre:file-media-read", listener);
    return () => ipcRenderer.removeListener("lyre:file-media-read", listener);
  },
  account: {
    cloudWorkspaces: (input: unknown) => ipcRenderer.invoke("lyre:account:cloudWorkspaces", input),
    listSync: (input: unknown) => ipcRenderer.invoke("lyre:account:listSync", input),
    usage: () => ipcRenderer.invoke("lyre:account:usage"),
    teamsPeople: (input: unknown) => ipcRenderer.invoke("lyre:account:teamsPeople", input),
    organizations: (input: unknown) => ipcRenderer.invoke("lyre:account:organizations", input),
    teamProof: (input: unknown) => ipcRenderer.invoke("lyre:account:team-proof", input),
    conversationShares: (input: unknown) =>
      ipcRenderer.invoke("lyre:account:conversationShares", input),
    request: (input: unknown) => ipcRenderer.invoke("lyre:account:request", input),
    signInWithPassword: (input: unknown) => ipcRenderer.invoke("lyre:account:password", input),
    deletion: (input: unknown) => ipcRenderer.invoke("lyre:account:deletion", input),
    billing: (input: unknown) => ipcRenderer.invoke("lyre:account:billing", input),
    directory: (input: unknown) => ipcRenderer.invoke("lyre:account:directory", input),
  },
  /**
   * A sandboxed frame for documents whose scripts must run. It has no network unless `network` is
   * set, and then only public https and wss. `create` returns where to load the document in a web view
   * (its address and session), or null where a `srcdoc` frame already runs scripts.
   */
  isolatedFrame: {
    create: (
      html: string,
      options?: { network?: boolean },
    ): Promise<{ url: string; partition: string } | null> =>
      ipcRenderer.invoke("lyre:isolated-frame:create", html, options),
    release: (url: string): Promise<void> => ipcRenderer.invoke("lyre:isolated-frame:release", url),
  },
  rendererDiagnostics: {
    sample: (sample: unknown) => ipcRenderer.send("lyre:renderer-diagnostics:sample", sample),
  },
  providerInstallation: (input: unknown) => ipcRenderer.invoke("lyre:provider-install", input),
  marketplace: {
    get: () => ipcRenderer.invoke("lyre:marketplace:get"),
    refresh: () => ipcRenderer.invoke("lyre:marketplace:refresh"),
    installation: (input: unknown) => ipcRenderer.invoke("lyre:marketplace:install", input),
  },
  extensions: {
    vscodium: (input: unknown) => ipcRenderer.invoke("lyre:extensions:vscodium", input),
    vscodiumView: (input: unknown) => ipcRenderer.invoke("lyre:extensions:vscodium:view", input),
    vscodiumRemote: (input: unknown) =>
      ipcRenderer.invoke("lyre:extensions:vscodium:remote", input),
  },
  safetyReporting: {
    request: (input: unknown) => ipcRenderer.invoke("lyre:safety-reporting:request", input),
  },
  clientPreview: {
    streamSources: () => ipcRenderer.invoke("lyre:client-preview:streamSources"),
    viewerApps: () => ipcRenderer.invoke("lyre:client-preview:viewerApps"),
    selectViewerApp: (input: unknown) =>
      ipcRenderer.invoke("lyre:client-preview:selectViewerApp", input),
    desktopAccess: (input: unknown) =>
      ipcRenderer.invoke("lyre:client-preview:desktopAccess", input),
    updateSavedPairings: (input?: {
      blockedSenders: { serverId: string; daemonPublicKeyB64?: string }[];
    }) => ipcRenderer.invoke("lyre:client-preview:updateSavedPairings", input),
    lanState: () => ipcRenderer.invoke("lyre:client-preview:lanState"),
    saveLan: (input: unknown) => ipcRenderer.invoke("lyre:client-preview:saveLan", input),
    hostState: (input?: unknown) =>
      input === undefined
        ? ipcRenderer.invoke("lyre:client-preview:hostState")
        : ipcRenderer.invoke("lyre:client-preview:hostState", input),
    approve: (input: unknown) => ipcRenderer.invoke("lyre:client-preview:approve", input),
    revoke: (input: unknown) => ipcRenderer.invoke("lyre:client-preview:revoke", input),
    teamList: (input?: unknown) =>
      input === undefined
        ? ipcRenderer.invoke("lyre:client-preview:teamList")
        : ipcRenderer.invoke("lyre:client-preview:teamList", input),
    teamCreate: (input: unknown) => ipcRenderer.invoke("lyre:client-preview:teamCreate", input),
    teamInvitation: (input: unknown) =>
      ipcRenderer.invoke("lyre:client-preview:teamInvitation", input),
    teamMembers: (input: unknown) => ipcRenderer.invoke("lyre:client-preview:teamMembers", input),
    teamKick: (input: unknown) => ipcRenderer.invoke("lyre:client-preview:teamKick", input),
    teamBan: (input: unknown) => ipcRenderer.invoke("lyre:client-preview:teamBan", input),
    teamBans: (input: unknown) => ipcRenderer.invoke("lyre:client-preview:teamBans", input),
    teamUnban: (input: unknown) => ipcRenderer.invoke("lyre:client-preview:teamUnban", input),
    teamDelete: (input: unknown) => ipcRenderer.invoke("lyre:client-preview:teamDelete", input),
    enroll: (input: unknown) => ipcRenderer.invoke("lyre:client-preview:enroll", input),
    enrollTeam: (input: unknown) => ipcRenderer.invoke("lyre:client-preview:enrollTeam", input),
    connections: () => ipcRenderer.invoke("lyre:client-preview:connections"),
    appIcon: (input: unknown) => ipcRenderer.invoke("lyre:client-preview:appIcon", input),
    desktopEligibility: (input: unknown) =>
      ipcRenderer.invoke("lyre:client-preview:desktopEligibility", input),
    open: (input: unknown) => ipcRenderer.invoke("lyre:client-preview:open", input),
    close: (input: unknown) => ipcRenderer.invoke("lyre:client-preview:close", input),
    state: (input: unknown) => ipcRenderer.invoke("lyre:client-preview:state", input),
    keepRunning: (input: unknown) => ipcRenderer.invoke("lyre:client-preview:keep-running", input),
    authentication: (viewerId: string) => ({
      control: (input: {
        operation: "status" | "begin" | "complete" | "cancel";
        attemptId?: string;
        intent?: unknown;
      }) =>
        ipcRenderer.invoke(`lyre:client-preview:auth-${input.operation}`, {
          viewerId,
          ...(input.attemptId ? { attemptId: input.attemptId } : {}),
          ...(input.intent ? { intent: input.intent } : {}),
        }),
      launch: (attemptId: string) =>
        ipcRenderer.invoke("lyre:client-preview:auth-launch", { viewerId, attemptId }),
      onReturn: (listener: (attemptId: string) => void) => {
        const handle = (_event: unknown, value: { viewerId?: string; attemptId?: string }) => {
          if (value?.viewerId === viewerId && typeof value.attemptId === "string")
            listener(value.attemptId);
        };
        ipcRenderer.on("lyre:client-preview:auth-return", handle);
        return () => ipcRenderer.removeListener("lyre:client-preview:auth-return", handle);
      },
    }),
    simulatorOpen: (input: unknown) =>
      ipcRenderer.invoke("lyre:client-preview:simulator-open", input),
    simulatorCapture: (input: unknown) =>
      ipcRenderer.invoke("lyre:client-preview:simulator-capture", input),
    simulatorInput: (input: unknown) =>
      ipcRenderer.invoke("lyre:client-preview:simulator-input", input),
    simulatorKeepRunning: (input: unknown) =>
      ipcRenderer.invoke("lyre:client-preview:simulator-keep-running", input),
    simulatorIdleStatus: (input: unknown) =>
      ipcRenderer.invoke("lyre:client-preview:simulator-idle-status", input),
    simulatorClose: (input: unknown) =>
      ipcRenderer.invoke("lyre:client-preview:simulator-close", input),
    simulatorProbeRoute: (input: unknown) =>
      ipcRenderer.invoke("lyre:client-preview:simulator-probe-route", input),
    simulatorStream: (
      input: { viewerId: string; maxDimension?: number },
      listener: {
        units(units: unknown): void | Promise<void>;
        ended(reason: "unavailable" | "ended"): void;
      },
    ) => {
      const { viewerId } = input;
      let stopped = false;
      const stop = () => {
        if (stopped) return;
        stopped = true;
        ipcRenderer.removeListener("lyre:client-preview:simulator-stream", receive);
        void ipcRenderer
          .invoke("lyre:client-preview:simulator-stream-stop", { viewerId })
          .catch(() => {});
      };
      const end = (reason: "unavailable" | "ended") => {
        if (stopped) return;
        stop();
        listener.ended(reason);
      };
      const receive = (
        _event: unknown,
        event: {
          viewerId: string;
          batch?: number;
          units?: unknown;
          ended?: "unavailable" | "ended";
        },
      ) => {
        if (stopped || event.viewerId !== viewerId) return;
        if (event.ended) return end(event.ended);
        void Promise.resolve(listener.units(event.units))
          .then(() =>
            ipcRenderer.invoke("lyre:client-preview:simulator-stream-ack", {
              viewerId,
              batch: event.batch,
            }),
          )
          .catch(() => end("ended"));
      };
      ipcRenderer.on("lyre:client-preview:simulator-stream", receive);
      void ipcRenderer
        .invoke("lyre:client-preview:simulator-stream-start", input)
        .catch(() => end("unavailable"));
      return stop;
    },
  },
  remoteOwner: {
    updateSavedPairings: () => ipcRenderer.invoke("lyre:remote-owner:updateSavedPairings"),
    lanState: () => ipcRenderer.invoke("lyre:remote-owner:lanState"),
    saveLan: (input: unknown) => ipcRenderer.invoke("lyre:remote-owner:saveLan", input),
    saveOverlay: (input: unknown) => ipcRenderer.invoke("lyre:remote-owner:saveOverlay", input),
    lanPin: () => ipcRenderer.invoke("lyre:remote-owner:lanPin"),
    prepareNearby: () => ipcRenderer.invoke("lyre:remote-owner:prepareNearby"),
    nearbyState: (input: unknown) => ipcRenderer.invoke("lyre:remote-owner:nearbyState", input),
    requestDirect: (input: unknown) => ipcRenderer.invoke("lyre:remote-owner:requestDirect", input),
    requestNearby: (input: unknown) => ipcRenderer.invoke("lyre:remote-owner:requestNearby", input),
    verifyNearby: (input: unknown) => ipcRenderer.invoke("lyre:remote-owner:verifyNearby", input),
    hostState: () => ipcRenderer.invoke("lyre:remote-owner:hostState"),
    manageHost: (input: unknown) => ipcRenderer.invoke("lyre:remote-owner:manageHost", input),
    approve: (input: unknown) => ipcRenderer.invoke("lyre:remote-owner:approve", input),
    setToggles: (input: unknown) => ipcRenderer.invoke("lyre:remote-owner:setToggles", input),
    setPermissions: (input: unknown) =>
      ipcRenderer.invoke("lyre:remote-owner:setPermissions", input),
    revoke: (input: unknown) => ipcRenderer.invoke("lyre:remote-owner:revoke", input),
    enroll: (input: unknown) => ipcRenderer.invoke("lyre:remote-owner:enroll", input),
    setWake: (input: unknown) => ipcRenderer.invoke("lyre:remote-owner:setWake", input),
    lockedHost: (input?: unknown) => ipcRenderer.invoke("lyre:remote-owner:lockedHost", input),
    webAccess: (input?: unknown) => ipcRenderer.invoke("lyre:remote-owner:webAccess", input),
    browserAccess: (input?: unknown) =>
      ipcRenderer.invoke("lyre:remote-owner:browserAccess", input),
    browserPressGuard: (input?: unknown) =>
      ipcRenderer.invoke("lyre:remote-owner:browserPressGuard", input),
    computerUse: (input?: unknown) => ipcRenderer.invoke("lyre:remote-owner:computerUse", input),
    computerUseApps: () => ipcRenderer.invoke("lyre:remote-owner:computerUseApps"),
    computerUseTalk: (input?: unknown) =>
      ipcRenderer.invoke("lyre:remote-owner:computerUseTalk", input),
    publicLinks: (input?: unknown) => ipcRenderer.invoke("lyre:remote-owner:publicLinks", input),
    enrollAccount: (input: unknown) => ipcRenderer.invoke("lyre:remote-owner:enrollAccount", input),
    connections: () => ipcRenderer.invoke("lyre:remote-owner:connections"),
    forgetHost: (input: unknown) => ipcRenderer.invoke("lyre:remote-owner:forgetHost", input),
  },
  network: {
    discoverHosts: () => ipcRenderer.invoke("lyre:remote-owner:discoverHosts"),
    startDiscovery: () => ipcRenderer.invoke("lyre:remote-owner:startDiscovery"),
    stopDiscovery: () => ipcRenderer.invoke("lyre:remote-owner:stopDiscovery"),
    onDiscoveryUpdate: (handler: EventHandler): (() => void) => {
      const listener = (_ipcEvent: Electron.IpcRendererEvent, payload: unknown) => {
        handler(payload);
      };
      ipcRenderer.on("lyre:remote-owner:discoveryUpdate", listener);
      return () => {
        ipcRenderer.removeListener("lyre:remote-owner:discoveryUpdate", listener);
      };
    },
    sendWake: (mac: string, destinations: readonly string[]) =>
      ipcRenderer.invoke("lyre:remote-owner:sendWake", { mac, destinations }),
  },
  // Channel names mirror features/remote-desktop/stream-relay/host-ipc.ts. This file may only
  // load "electron" at runtime, so the literals are inlined on purpose.
  streamRelay: {
    start: (input: unknown) => ipcRenderer.invoke("lyre:stream-relay:start", input),
    update: (input: unknown) => ipcRenderer.invoke("lyre:stream-relay:update", input),
    forward: (message: unknown) => ipcRenderer.invoke("lyre:stream-relay:forward", message),
    stop: () => ipcRenderer.invoke("lyre:stream-relay:stop"),
    status: () => ipcRenderer.invoke("lyre:stream-relay:status"),
    onMessage: (handler: EventHandler): (() => void) => {
      const listener = (_ipcEvent: Electron.IpcRendererEvent, payload: unknown) => {
        handler(payload);
      };
      ipcRenderer.on("paseo:event:stream-relay-message", listener);
      return () => {
        ipcRenderer.removeListener("paseo:event:stream-relay-message", listener);
      };
    },
  },
  virtualDisplay: {
    setup: () => ipcRenderer.invoke("lyre:virtual-display:setup"),
  },
  // Mirrors features/remote-desktop/elevated-input/ipc.ts; presence only.
  elevatedInput: {
    available: () => ipcRenderer.invoke("lyre:elevated-input:available"),
  },
  // Mirrors features/remote-desktop/elevated-input/viewer-ipc.ts; the private key never crosses.
  elevatedViewer: {
    publicKey: () => ipcRenderer.invoke("lyre:elevated-viewer:public-key"),
    newEphemeral: () => ipcRenderer.invoke("lyre:elevated-viewer:ephemeral"),
    signTranscript: (transcript: unknown) =>
      ipcRenderer.invoke("lyre:elevated-viewer:sign", transcript),
    ecdh: (own: unknown, peer: unknown) =>
      ipcRenderer.invoke("lyre:elevated-viewer:ecdh", own, peer),
    getPin: (computerId: unknown) => ipcRenderer.invoke("lyre:elevated-viewer:pin-get", computerId),
    setPin: (computerId: unknown, serviceKey: unknown) =>
      ipcRenderer.invoke("lyre:elevated-viewer:pin-set", computerId, serviceKey),
  },
  previewRtc: {
    start: (input: unknown) => ipcRenderer.invoke("lyre:preview-rtc:start", input),
    forward: (message: unknown) => ipcRenderer.invoke("lyre:preview-rtc:forward", message),
    stop: () => ipcRenderer.invoke("lyre:preview-rtc:stop"),
    status: () => ipcRenderer.invoke("lyre:preview-rtc:status"),
    onMessage: (handler: EventHandler): (() => void) => {
      const listener = (_ipcEvent: Electron.IpcRendererEvent, payload: unknown) => handler(payload);
      ipcRenderer.on("paseo:event:preview-rtc-host-message", listener);
      return () => ipcRenderer.removeListener("paseo:event:preview-rtc-host-message", listener);
    },
  },
  platform: process.platform,
  deviceName: readArgValue("--paseo-device-name="),
  osVersion: readArgValue("--paseo-os-version="),
  windowChromeMode: readWindowChromeMode(),
  // TEMP-DIAG: renderer -> main log channel for close-churn diagnosis.
  logDiag: (message: string) => {
    try {
      ipcRenderer.send("paseo:diag-close", String(message).slice(0, 20000));
    } catch {
      // ignore
    }
  },
  browserHostLabel: readArgValue("--paseo-browser-host-label="),
  browserHostInstanceId: readArgValue("--paseo-browser-host-instance-id="),
  invoke: (command: string, args?: Record<string, unknown>) =>
    ipcRenderer.invoke("paseo:invoke", command, args),
  getPendingOpenProject: () =>
    ipcRenderer.invoke("paseo:get-pending-open-project") as Promise<string | null>,
  invitationLink: {
    ready: () => ipcRenderer.invoke("paseo:invitation-link:ready") as Promise<string | null>,
  },
  agentNavigation: {
    ready: () =>
      ipcRenderer.invoke("paseo:agent-navigation:ready") as Promise<PaseoInternalLinkTarget | null>,
  },
  events: {
    on: (event: string, handler: EventHandler): Promise<() => void> => {
      const listener = (_ipcEvent: Electron.IpcRendererEvent, payload: unknown) => {
        handler(payload);
      };
      ipcRenderer.on(`paseo:event:${event}`, listener);
      return Promise.resolve(() => {
        ipcRenderer.removeListener(`paseo:event:${event}`, listener);
      });
    },
  },
  // The floating live card window. Main validates every message and who sent it.
  floatingLiveCard: {
    isOverlayWindow: process.argv.includes("--amble-floating-live-card"),
    open: (state: unknown) => ipcRenderer.invoke("amble:floating-live-card:open", state),
    close: () => ipcRenderer.invoke("amble:floating-live-card:close"),
    sendState: (state: unknown) => ipcRenderer.send("amble:floating-live-card:state", state),
    sendControl: (control: unknown) =>
      ipcRenderer.send("amble:floating-live-card:control", control),
    onState: (handler: EventHandler): (() => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: unknown) => handler(payload);
      ipcRenderer.on("amble:floating-live-card:state", listener);
      return () => ipcRenderer.removeListener("amble:floating-live-card:state", listener);
    },
    onControl: (handler: EventHandler): (() => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: unknown) => handler(payload);
      ipcRenderer.on("amble:floating-live-card:control", listener);
      return () => ipcRenderer.removeListener("amble:floating-live-card:control", listener);
    },
  },
  // Work on this computer (#16): main owns the switch, grants, approval and runner.
  workOnThisComputer: {
    status: (serverId: string) =>
      ipcRenderer.invoke("amble:work-on-this-computer:status", { serverId }),
    setEnabled: (input: unknown) =>
      ipcRenderer.invoke("amble:work-on-this-computer:set-enabled", input),
    setClass: (input: unknown) =>
      ipcRenderer.invoke("amble:work-on-this-computer:set-class", input),
    setAgentMode: (input: unknown) =>
      ipcRenderer.invoke("amble:work-on-this-computer:set-agent-mode", input),
    stop: (serverId: string) =>
      ipcRenderer.invoke("amble:work-on-this-computer:stop", { serverId }),
    cancelHost: (serverId: string) =>
      ipcRenderer.invoke("amble:work-on-this-computer:cancel-host", { serverId }),
    cancelOperation: (operationId: string) =>
      ipcRenderer.invoke("amble:work-on-this-computer:cancel-operation", { operationId }),
    forget: (serverId: string) =>
      ipcRenderer.invoke("amble:work-on-this-computer:forget", { serverId }),
    execute: (input: unknown) => ipcRenderer.invoke("amble:work-on-this-computer:execute", input),
    onStatus: (handler: EventHandler): (() => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: unknown) => handler(payload);
      ipcRenderer.on("amble:work-on-this-computer:changed", listener);
      return () => ipcRenderer.removeListener("amble:work-on-this-computer:changed", listener);
    },
  },
  // The pop-out pet window. Main validates every message and who sent it.
  petOverlay: {
    isOverlayWindow: process.argv.includes(PET_OVERLAY_ARGUMENT),
    open: (request: { bounds: unknown; screen?: boolean }) =>
      ipcRenderer.invoke("amble:pet-overlay:open", request),
    close: (petId?: string) => ipcRenderer.invoke("amble:pet-overlay:close", petId),
    setBounds: (bounds: unknown) => ipcRenderer.send("amble:pet-overlay:set-bounds", bounds),
    setIgnoreMouse: (ignore: boolean) => ipcRenderer.send("amble:pet-overlay:ignore-mouse", ignore),
    sendState: (state: unknown) => ipcRenderer.send("amble:pet-overlay:state", state),
    sendControl: (control: unknown) => ipcRenderer.send("amble:pet-overlay:control", control),
    onState: (handler: EventHandler): (() => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: unknown) => handler(payload);
      ipcRenderer.on("amble:pet-overlay:state", listener);
      return () => ipcRenderer.removeListener("amble:pet-overlay:state", listener);
    },
    onControl: (handler: EventHandler): (() => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: unknown) => handler(payload);
      ipcRenderer.on("amble:pet-overlay:control", listener);
      return () => ipcRenderer.removeListener("amble:pet-overlay:control", listener);
    },
  },
  // Only the model picker window of "Ask about your screen" has this.
  ...(process.argv.includes(SCREEN_ASK_PICKER_ARGUMENT)
    ? {
        screenAskPicker: {
          ready: () => ipcRenderer.invoke("lyre:screen-ask:picker:ready"),
          act: (action: unknown) => ipcRenderer.invoke("lyre:screen-ask:picker:act", action),
          onState(listener: (state: unknown) => void) {
            const handle = (_event: unknown, state: unknown) => listener(state);
            ipcRenderer.on("lyre:screen-ask:picker:state", handle);
            return () => ipcRenderer.removeListener("lyre:screen-ask:picker:state", handle);
          },
        },
      }
    : {}),
  quickAsk: {
    isQuickAskWindow: process.argv.includes(QUICK_ASK_ARGUMENT),
    status: () => ipcRenderer.invoke("amble:quick-ask:status"),
    setShortcut: (accelerator: string | null) =>
      ipcRenderer.invoke("amble:quick-ask:set-shortcut", accelerator),
    captureShortcut: (capturing: boolean) =>
      ipcRenderer.invoke("amble:quick-ask:capture", capturing),
    askBot: (botId: string, botTitle?: string) =>
      ipcRenderer.invoke("amble:quick-ask:ask-bot", {
        botId,
        ...(botTitle ? { botTitle } : {}),
      }),
    submit: (text: string) => ipcRenderer.invoke("amble:quick-ask:submit", text),
    hide: () => ipcRenderer.invoke("amble:quick-ask:hide"),
    take: () => ipcRenderer.invoke("amble:quick-ask:take") as Promise<string | null>,
    takeBotAsk: () =>
      ipcRenderer.invoke("amble:quick-ask:take-bot-ask") as Promise<{
        text: string;
        botId: string;
        botTitle?: string;
      } | null>,
    onShown: (handler: (payload?: { botTitle?: string }) => void): (() => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload?: { botTitle?: string }) =>
        handler(payload);
      ipcRenderer.on("amble:quick-ask:shown", listener);
      return () => ipcRenderer.removeListener("amble:quick-ask:shown", listener);
    },
  },
  window: {
    prepareTabDrag: (input: { route: string; token: string }) =>
      ipcRenderer.invoke("paseo:window:prepareTabDrag", input),
    dropTab: (input: { route: string; token: string; paneId: string; index: number }) =>
      ipcRenderer.invoke("paseo:window:dropTab", input),
    endTabDrag: (token: string) => ipcRenderer.invoke("paseo:window:endTabDrag", token),
    transferTabs: (input: { route: string; token: string; privateBrowserIds: string[] }) =>
      ipcRenderer.invoke("paseo:window:transferTabs", input),
    tabTransfersReady: () => ipcRenderer.invoke("paseo:window:tabTransfersReady"),
    activeDetachedTabs: (): Promise<string[]> =>
      ipcRenderer.invoke("paseo:window:activeDetachedTabs"),
    acknowledgeTabs: (input: { token: string; accepted: boolean }) =>
      ipcRenderer.invoke("paseo:window:acknowledgeTabs", input),
    detachedTabToken:
      process.argv
        .find((argument) => argument.startsWith(DETACHED_TAB_ARGUMENT_PREFIX))
        ?.slice(DETACHED_TAB_ARGUMENT_PREFIX.length) ?? null,
    openDetachedTab: (input: { route: string; token: string; privateBrowserId?: string }) =>
      ipcRenderer.invoke("paseo:window:detachTab", input),
    reattachTabs: (input: { route: string; token: string; privateBrowserIds: string[] }) =>
      ipcRenderer.invoke("paseo:window:reattachTabs", input),
    cancelDetachedTab: (token: string) => ipcRenderer.invoke("paseo:window:cancelDetach", token),
    completeDetachedTab: (token: string) =>
      ipcRenderer.invoke("paseo:window:completeDetach", token),
    openNew: (options?: { pendingOpenProjectPath?: string | null }) =>
      ipcRenderer.invoke("paseo:window:openNew", options),
    getCurrentWindow: () => ({
      minimize: () => ipcRenderer.invoke("paseo:window:minimize"),
      close: () => ipcRenderer.invoke("paseo:window:close"),
      toggleMaximize: () => ipcRenderer.invoke("paseo:window:toggleMaximize"),
      isMaximized: () => ipcRenderer.invoke("paseo:window:isMaximized"),
      setFullscreen: (fullscreen: boolean) =>
        ipcRenderer.invoke("paseo:window:setFullscreen", fullscreen),
      isFullscreen: () => ipcRenderer.invoke("paseo:window:isFullscreen"),
      updateChrome: (update: { backgroundColor?: string; trafficLightOffsetY?: number }) =>
        ipcRenderer.invoke("paseo:window:updateChrome", update),
      onResized: (handler: EventHandler): (() => void) => {
        const listener = (_ipcEvent: Electron.IpcRendererEvent, payload: unknown) => {
          handler(payload);
        };
        ipcRenderer.on("paseo:window:resized", listener);
        return () => {
          ipcRenderer.removeListener("paseo:window:resized", listener);
        };
      },
      setBadgeCount: (count?: number) => ipcRenderer.invoke("paseo:window:setBadgeCount", count),
    }),
  },
  dialog: {
    ask: (message: string, options?: Record<string, unknown>) =>
      ipcRenderer.invoke("paseo:dialog:ask", message, options),
    askWithCheckbox: (message: string, options: Record<string, unknown>) =>
      ipcRenderer.invoke("paseo:dialog:askWithCheckbox", message, options),
    open: (options?: Record<string, unknown>) => ipcRenderer.invoke("paseo:dialog:open", options),
  },
  notification: {
    isSupported: () => ipcRenderer.invoke("paseo:notification:isSupported"),
    sendNotification: (payload: {
      title: string;
      body?: string;
      data?: Record<string, unknown>;
      sender?: { profile: string; displayName: string };
    }) => ipcRenderer.invoke("paseo:notification:send", payload),
    storeSenderPicture: (input: { profile: string; png: string }) =>
      ipcRenderer.invoke("paseo:notification:sender-picture:store", input),
    removeSenderPicture: (profile: string) =>
      ipcRenderer.invoke("paseo:notification:sender-picture:remove", profile),
    pruneSenderPictures: (keep: readonly string[]) =>
      ipcRenderer.invoke("paseo:notification:sender-picture:prune", keep),
  },
  opener: {
    openUrl: (url: string) => ipcRenderer.invoke("paseo:opener:openUrl", url),
    listAllowedProtocols: () =>
      ipcRenderer.invoke("paseo:opener:listAllowedProtocols") as Promise<string[]>,
    resetAllowedProtocols: () =>
      ipcRenderer.invoke("paseo:opener:resetAllowedProtocols") as Promise<void>,
  },
  editor: {
    listTargets: (input?: { workspacePath?: string }) =>
      ipcRenderer.invoke("paseo:editor:listTargets", input),
    openTarget: (input: {
      editorId: string;
      workspacePath: string;
      filePath?: string;
      line?: number;
      column?: number;
    }) => ipcRenderer.invoke("paseo:editor:openTarget", input),
    openDefaultApp: (input: { path: string }) =>
      ipcRenderer.invoke("paseo:editor:openDefaultApp", input),
  },
  webUtils: {
    getPathForFile: (file: File) => webUtils.getPathForFile(file),
  },
  menu: {
    showContextMenu: (input?: Record<string, unknown>) =>
      ipcRenderer.invoke("paseo:menu:showContextMenu", input),
    setCapturingShortcut: (capturing: boolean) =>
      ipcRenderer.invoke("paseo:menu:set-capturing-shortcut", capturing),
    setReserveCtrlR: (reserved: boolean) =>
      ipcRenderer.invoke("paseo:menu:set-reserve-ctrl-r", reserved),
  },
  browser: {
    profiles: {
      request: (input: BrowserProfilesRequest) =>
        ipcRenderer.invoke("paseo:browser:profiles", input),
    },
    switchProfileGuest: (input: BrowserProfileGuestSwitchRequest) =>
      ipcRenderer.invoke("paseo:browser:profile-guest-switch", input),
    setShortcutPolicy: (input: BrowserKeyboardPolicy) =>
      ipcRenderer.invoke("paseo:browser:set-shortcut-policy", input),
    profilePartition: PASEO_BROWSER_PROFILE_PARTITION,
    listProfiles: () => ipcRenderer.invoke("paseo:browser:list-profiles"),
    createProfile: (input: unknown) => ipcRenderer.invoke("paseo:browser:create-profile", input),
    renameProfile: (input: unknown) => ipcRenderer.invoke("paseo:browser:rename-profile", input),
    removeProfile: (input: unknown) => ipcRenderer.invoke("paseo:browser:remove-profile", input),
    registerAttachedBrowser: (input: AttachedBrowserRegistration) =>
      ipcRenderer.invoke("paseo:browser:register-attached", input),
    onUserInteraction: (listener: (input: { browserId: string; workspaceId: string }) => void) => {
      const handler = (
        _event: Electron.IpcRendererEvent,
        input: { browserId: string; workspaceId: string },
      ) => listener(input);
      ipcRenderer.on("paseo:browser:user-interaction", handler);
      return () => ipcRenderer.off("paseo:browser:user-interaction", handler);
    },
    unregisterWorkspaceBrowser: (browserId: string) =>
      ipcRenderer.invoke("paseo:browser:unregister-workspace-browser", browserId),
    setWorkspaceActiveBrowser: (input: {
      serverId: string;
      workspaceId: string;
      browserId: string | null;
    }) => ipcRenderer.invoke("paseo:browser:set-workspace-active-browser", input),
    setDisplayFeature: (input: Record<string, unknown>) =>
      ipcRenderer.invoke("paseo:browser:set-display-feature", input),
    setDeviceEmulation: (input: Record<string, unknown>) =>
      ipcRenderer.invoke("paseo:browser:set-device-emulation", input),
    focus: (browserId: string) => ipcRenderer.invoke("paseo:browser:focus", browserId),
    signIn: (input: Record<string, unknown>) => ipcRenderer.invoke("paseo:browser:sign-in", input),
    openDevTools: (browserId: string) =>
      ipcRenderer.invoke("paseo:browser:open-devtools", browserId),
    clearProfile: (
      input?: string[] | { slug?: string; legacyBrowserIds?: string[]; hostServerIds?: string[] },
      hostServerIds?: string[],
    ) =>
      ipcRenderer.invoke(
        "paseo:browser:clear-profile",
        // Amble's settings page passes the two lists positionally.
        Array.isArray(input) ? { legacyBrowserIds: input, hostServerIds } : input,
      ),
    ensureHostProxy: (input: BrowserProxyEnsureInput) =>
      ipcRenderer.invoke(
        "paseo:browser-proxy:ensure-host",
        input,
      ) as Promise<BrowserProxyStatusSnapshot>,
    updateHostProxyTarget: (input: { serverId: string; target: HostTransportSpec }) =>
      ipcRenderer.invoke("paseo:browser-proxy:update-target", input),
    getHostProxyStatus: (serverId: string) =>
      ipcRenderer.invoke(
        "paseo:browser-proxy:get-status",
        serverId,
      ) as Promise<BrowserProxyStatusSnapshot | null>,
    releaseHostProxy: (serverId: string) =>
      ipcRenderer.invoke("paseo:browser-proxy:release-host", serverId),
    deliverProxyTicket: (input: { requestId: string; ticket?: string; error?: string }) =>
      ipcRenderer.invoke("paseo:browser-proxy:deliver-ticket", input),
    executeAutomationCommand: (
      request: Record<string, unknown>,
      context: { serverId: string; uploadRoot: string | null },
    ) => ipcRenderer.invoke("paseo:browser:execute-automation-command", request, context),
    acknowledgeFocusGuard: (input: { token: string; composing: boolean }) =>
      ipcRenderer.send("paseo:browser:focus-guard-ready", input),
    captureElement: (
      browserId: string,
      rect?: { x: number; y: number; width: number; height: number },
    ) => ipcRenderer.invoke("paseo:browser:capture-element", browserId, rect),
    copyElement: (payload: { text?: string; imageDataUrl?: string }) =>
      ipcRenderer.invoke("paseo:browser:copy-element", payload),
  },
};

contextBridge.exposeInMainWorld("ambleDesktop", desktopBridge);
// COMPAT(desktopBridgeIdentity): retained for previously installed renderer consumers.
contextBridge.exposeInMainWorld("paseoDesktop", desktopBridge);
