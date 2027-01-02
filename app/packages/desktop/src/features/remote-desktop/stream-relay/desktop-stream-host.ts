import os from "node:os";
import path from "node:path";
import { app, clipboard, ClipboardItem, desktopCapturer, systemPreferences } from "electron";
import {
  createElectronSyncClipboard,
  type ElectronClipboardLike,
  createNativeClipboardAdapter,
  type NativeClipboardAdapter,
} from "./native-clipboard.js";
import { createStillCapture } from "./still-capture.js";
import { createAgentInput } from "./agent-input.js";
import type { StreamHostCapabilities, StreamIceServer } from "@getpaseo/protocol/remote-desktop";
import { DesktopStreamEngine } from "./engine.js";
import { EngineCommandSinkAdapter } from "./engine-command-sink.js";
import { StreamEngineBridge } from "./engine-bridge.js";
import type { EngineBridgeSession } from "./engine-bridge.js";
import {
  WindowCapturePipeline,
  unavailableInputSink,
  type CaptureInputSink,
} from "./capture-window.js";
import { createElectronCaptureWindowFactory } from "./electron-capture-window.js";
import { createWindowsInputSink, windowsPointerModes } from "./input-windows.js";
import { createWindowsWindowSizeController } from "./window-size-windows.js";
import { createMacInputSink, MAC_POINTER_MODES } from "./input-macos.js";
import { wakeForLockedSessions, wakeMacDisplay, type WakeDisplay } from "./display-wake.js";
import type { StreamSourceRegistry } from "./source-registry.js";
import type { EngineVirtualDisplayCommands } from "./engine-bridge.js";
import type { StreamVirtualDisplayCapability } from "@getpaseo/protocol/whole-desktop";
import type { StreamCapturePipeline } from "./engine.js";
import {
  createElevatedHostForEngine,
  type ElevatedHostLink,
} from "../elevated-input/channel-bridge.js";
import { createElevatedDeviceLinks } from "../elevated-input/device-links.js";
import {
  closeGamepad,
  createGamepadHostForEngine,
  engineGamepadOption,
} from "../gamepad/engine-link.js";
import type { ViGEmBackend } from "../gamepad/vigem-injector.js";
import { getHostLockState } from "../../host-presence/lock-state/index.js";
import type { WindowsSecureDesktopSession } from "./windows-secure-desktop/index.js";

/**
 * Desktop host composition: the local engine, the Electron capture pipeline,
 * the OS input sink, and (when a daemon session is supplied) the bridge that
 * registers the engine and answers daemon commands.
 *
 * The capture/input half is Electron-only; the bridge half is protocol-only.
 * Keeping them composed here means `main.ts` has one call site and tests can
 * construct the same host with fakes.
 */

export interface DesktopStreamHostOptions {
  registry: StreamSourceRegistry;
  clipboard?: NativeClipboardAdapter;
  /** Authenticated daemon owner session; omit to run without registration. */
  session?: EngineBridgeSession;
  capabilities?: StreamHostCapabilities;
  /** Test seam for the virtual-pad driver; production uses ViGEmBus through ViGEmClient. */
  gamepadBackend?: ViGEmBackend;
  /** COMPAT(streamIce): added 2026-09-21; host-configured STUN/TURN servers. */
  iceServers?: readonly StreamIceServer[];
  virtualDisplay?: {
    capability: StreamVirtualDisplayCapability;
    commands: EngineVirtualDisplayCommands;
  };
  /** Optional consented Linux portal source, still behind the same engine policy. */
  portalPipeline?: StreamCapturePipeline;
  /** Injected in tests; the installed host reads the Electron lock reporter. */
  isHostLocked?: () => boolean;
  /** Injected in tests; a Mac host runs `caffeinate`. */
  wakeDisplay?: WakeDisplay;
  /** Platform test seam; OS permission checks remain with the input adapter. */
  platform?: NodeJS.Platform;
  /** Main composition withholds unqualified OS input in the Store edition. */
  nativeInputAllowed?: boolean;
}

export interface DesktopStreamHost {
  engine: DesktopStreamEngine;
  bridge: StreamEngineBridge | null;
  close(): Promise<void>;
}

/**
 * Linux has no host-wide input sink: its only input is the session-bound EIS sink that a consented
 * portal screen brings with it (virtual-display/linux-portal-input.ts). Never select SendInput there.
 */
export function createHostInputSink(platform: NodeJS.Platform): CaptureInputSink {
  if (platform === "darwin") return createMacInputSink();
  if (platform === "win32") return createWindowsInputSink();
  return unavailableInputSink();
}

function createHostClipboard(options: DesktopStreamHostOptions): NativeClipboardAdapter {
  return createNativeClipboardAdapter(
    options.clipboard ?? {
      readText: () => clipboard.readText(),
      writeText: (text) => clipboard.writeText(text),
      ...createElectronSyncClipboard(
        clipboard as unknown as ElectronClipboardLike,
        (types) => new ClipboardItem(types),
      ),
    },
  );
}

function applyClipboardCapabilities(
  capabilities: StreamHostCapabilities,
  options: DesktopStreamHostOptions,
  platform: NodeJS.Platform,
  nativeInputAllowed: boolean,
): void {
  capabilities.nativeClipboard =
    nativeInputAllowed &&
    (platform === "win32" || platform === "darwin") &&
    options.capabilities?.nativeClipboard !== false;
  const hostClipboard = createHostClipboard(options);
  // Automatic sync needs concealed-item detection and PNG on this host; without both it is not offered.
  capabilities.nativeClipboardSync =
    capabilities.nativeClipboard === true &&
    options.capabilities?.nativeClipboardSync !== false &&
    Boolean(hostClipboard.readSync && hostClipboard.writePng);
}

function hostCapabilities(
  options: DesktopStreamHostOptions,
  platform: NodeJS.Platform,
  nativeInputAllowed: boolean,
): StreamHostCapabilities {
  const capabilities: StreamHostCapabilities = {
    ...(options.capabilities ?? {
      // The list of encoders a viewer may request, not a claim about the GPU: Chromium
      // picks its own encoder, which `measuredEncoder` reports once a stream has run.
      encoders: ["software"],
      softwareFallback: true,
      maxFrameRate: 120,
      videoPreferences: ["detail", "motion"],
      // Windows and macOS map normalized pointer coordinates to their bound
      // capture target; Linux has no session-bound EIS input sink yet.
      ...(process.platform === "win32" || process.platform === "darwin"
        ? { pointerSpace: "normalized" as const, textInput: true }
        : {}),
    }),
  };
  applyClipboardCapabilities(capabilities, options, platform, nativeInputAllowed);
  if (!nativeInputAllowed) {
    delete capabilities.pointerSpace;
    delete capabilities.textInput;
  }
  capabilities.appDocumentLaunch = true;
  if (platform === "win32" || platform === "darwin") capabilities.liveBitrateUpdate = true;
  // Linux advertises it only when a portal screen pipeline exists; each source still has to prove
  // support, so a host with no consented portal screen never offers a live change.
  if (platform === "linux" && options.portalPipeline?.supportsLiveBitrate)
    capabilities.liveBitrateUpdate = true;
  if (nativeInputAllowed && (platform === "win32" || platform === "darwin"))
    capabilities.directInput = true;
  // COMPAT(pointerModes): advertised only with native input and the direct channel that carries it.
  applyPointerModes(capabilities, platform, nativeInputAllowed);
  return capabilities;
}

function applyPointerModes(
  capabilities: StreamHostCapabilities,
  platform: NodeJS.Platform,
  nativeInputAllowed: boolean,
): void {
  if (nativeInputAllowed && platform === "win32")
    capabilities.pointerModes = windowsPointerModes(os.release());
  else if (nativeInputAllowed && platform === "darwin")
    capabilities.pointerModes = [...MAC_POINTER_MODES];
  else delete capabilities.pointerModes;
}

/** A locked Mac's display is usually off, which leaves nothing to capture. */
function withMacDisplayWake(
  platform: NodeJS.Platform,
  pipeline: StreamCapturePipeline,
  options: {
    registry: { listDesktopScreens(): readonly { id: string }[] };
    wakeDisplay?: WakeDisplay;
  },
): StreamCapturePipeline {
  if (platform !== "darwin") return pipeline;
  return wakeForLockedSessions(
    pipeline,
    (sourceId) => options.registry.listDesktopScreens().some((screen) => screen.id === sourceId),
    options.wakeDisplay ?? wakeMacDisplay,
  );
}

/**
 * Windows ordinary input cannot reach a lock screen; only sealed frames for the elevated
 * service pass there, and only for a screen session the owner allowed while locked.
 */
function lockScreenGate(
  platform: NodeJS.Platform,
  nativeInputAllowed: boolean,
  registry: { listDesktopScreens(): readonly { id: string }[] },
) {
  return (sourceId: string, allowLockedDesktop: boolean) =>
    platform === "win32" &&
    nativeInputAllowed &&
    allowLockedDesktop &&
    registry.listDesktopScreens().some((screen) => screen.id === sourceId);
}

/** Where removed pairings are matched to lock screen grants; absent outside a real app. */
function elevatedDeviceLinks() {
  try {
    const file = path.join(app.getPath("userData"), "elevated-device-links.json");
    return createElevatedDeviceLinks({ file });
  } catch {
    return undefined;
  }
}

export function createDesktopStreamHost(options: DesktopStreamHostOptions): DesktopStreamHost {
  const platform = options.platform ?? process.platform;
  const nativeInputAllowed = options.nativeInputAllowed !== false;
  const capabilities = hostCapabilities(options, platform, nativeInputAllowed);
  const iceServers = options.iceServers ?? [];
  let bridge: StreamEngineBridge | null = null;
  let sink: EngineCommandSinkAdapter | null = null;
  const input = nativeInputAllowed ? createHostInputSink(process.platform) : unavailableInputSink();
  const ownerDesktops = new Map<string, WindowsSecureDesktopSession>();
  const routedInput: CaptureInputSink = {
    startSession: (id, target) => input.startSession?.(id, target),
    endSession: (id) => input.endSession?.(id),
    applyInput: (id, event) => {
      const owner = ownerDesktops.get(id);
      return owner?.isSecure() ? owner.input(event) : input.applyInput(id, event);
    },
  };
  const isHostLocked = options.isHostLocked ?? (() => getHostLockState().locked);
  const windowSizes = createWindowsWindowSizeController({ isHostLocked });
  const electronPipeline = new WindowCapturePipeline({
    windows: createElectronCaptureWindowFactory({
      onEncoderMeasured: (kind) => engine.noteMeasuredEncoder(kind),
      onSecureDesktopSession: (id, session) => {
        if (session) ownerDesktops.set(id, session);
        else ownerDesktops.delete(id);
      },
    }),
    input: routedInput,
    windowSizes,
    resolveSource: (sourceId) => options.registry.resolveTarget(sourceId),
    screenTopology: options.registry,
  });
  const sourcePipeline: StreamCapturePipeline = {
    supportsLiveBitrate: (sourceId) =>
      options.registry.resolveTarget(sourceId)?.portalLeaseId
        ? options.portalPipeline?.supportsLiveBitrate?.(sourceId) === true
        : electronPipeline.supportsLiveBitrate(sourceId),
    start: (request) => {
      const target = options.registry.resolveTarget(request.sourceId);
      if (!target) throw new Error("STREAM_SIBLING_DENIED");
      if (target.portalLeaseId)
        return options.portalPipeline
          ? options.portalPipeline.start(request)
          : Promise.reject(new Error("STREAM_UNAVAILABLE"));
      return electronPipeline.start(request);
    },
  };
  const pipeline = withMacDisplayWake(platform, sourcePipeline, options);
  // One relay per host. It is built only where the service can exist (Windows with native input)
  // and connects to the pipe only when a viewer asks, so a host with no service installed never
  // touches it and its input path is unchanged.
  const elevated: ElevatedHostLink | undefined =
    nativeInputAllowed && platform === "win32"
      ? createElevatedHostForEngine({
          authorized: (sessionId) => engine.elevatedAuthorized(sessionId),
          deviceOf: (sessionId) => engine.sessionOwner(sessionId),
          links: elevatedDeviceLinks(),
        })
      : undefined;
  // Gamepads: silent unless the ViGEmBus driver and a ViGEmClient.dll answer a viewer's probe.
  const gamepad = createGamepadHostForEngine({
    platform,
    nativeInputAllowed,
    backend: options.gamepadBackend,
    authorized: (sessionId) => engine.gamepadAuthorized(sessionId),
  });
  const engine: DesktopStreamEngine = new DesktopStreamEngine({
    ...(elevated ? { elevated } : {}),
    ...engineGamepadOption(gamepad),
    directory: {
      list: () => options.registry.list(),
      has: (sourceId) => options.registry.has(sourceId),
    },
    capabilities,
    resizeAllowed: () => !isHostLocked(),
    bitrateAllowed: (sourceId, allowLockedDesktop) =>
      (!isHostLocked() || (platform === "darwin" && allowLockedDesktop)) &&
      options.registry.listDesktopScreens().some((screen) => screen.id === sourceId),
    clipboard: createHostClipboard(options),
    // ADR-0165: agent keys and pointer. Native screens on Windows and macOS only, and never on a locked
    // host: the unattended setting is for a person working remotely, not for an agent at a lock screen.
    ...(nativeInputAllowed && (platform === "win32" || platform === "darwin")
      ? {
          agentInput: createAgentInput({
            sink: routedInput,
            resolveTarget: (sourceId) => options.registry.resolveTarget(sourceId),
            allowed: (sourceId) =>
              !isHostLocked() &&
              options.registry.listDesktopScreens().some((screen) => screen.id === sourceId),
          }),
        }
      : {}),
    // ADR-0158: still frames for Owner-approved agent sessions. Native screens on Windows and macOS only,
    // under the same host lock check as clipboard; a locked or secure desktop is never captured here.
    ...(platform === "win32" || platform === "darwin"
      ? {
          stills: {
            capture: createStillCapture({
              getSources: (request) =>
                desktopCapturer.getSources(request) as unknown as ReturnType<
                  Parameters<typeof createStillCapture>[0]["getSources"]
                >,
              displayIdFor: (sourceId) => options.registry.resolveTarget(sourceId)?.displayId,
              screenPermission: () =>
                platform === "darwin"
                  ? systemPreferences.getMediaAccessStatus("screen") === "granted"
                    ? "granted"
                    : "denied"
                  : "granted",
              nowMs: () => Date.now(),
            }),
          },
          stillAllowed: (sourceId: string) =>
            !isHostLocked() &&
            options.registry.listDesktopScreens().some((screen) => screen.id === sourceId) &&
            Boolean(options.registry.resolveTarget(sourceId)?.displayId),
        }
      : {}),
    clipboardAllowed: (sourceId, operation) =>
      !isHostLocked() &&
      options.registry.listDesktopScreens().some((screen) => screen.id === sourceId) &&
      Boolean(options.registry.resolveTarget(sourceId)?.displayId) &&
      (platform !== "darwin" ||
        (systemPreferences.getMediaAccessStatus("screen") === "granted" &&
          (operation === "read" || systemPreferences.isTrustedAccessibilityClient(false)))),
    pointerSpaceForSource: (sourceId) =>
      options.portalPipeline && options.registry.resolveTarget(sourceId)?.portalLeaseId
        ? "normalized"
        : undefined,
    inputAllowed: (sourceId, allowLockedDesktop) =>
      nativeInputAllowed &&
      (!isHostLocked() ||
        (platform === "darwin" && allowLockedDesktop) ||
        !options.registry.listDesktopScreens().some((screen) => screen.id === sourceId)),
    lockScreenAllowed: lockScreenGate(platform, nativeInputAllowed, options.registry),
    hostLocked: isHostLocked,
    ...(iceServers.length > 0 ? { iceServers } : {}),
    pipeline,
    onSessionRetired: (sessionId, reason) => {
      // A capture that ends on its own retires daemon-side through the bridge;
      // a session the daemon already stopped has no mapped id and reports nothing.
      const report = sink?.sessionEnded(sessionId, reason) ?? null;
      if (report) bridge?.reportEnded(report.sessionId, report.reason);
    },
    onSessionSignal: (sessionId, signal) => {
      const mapped = sink?.sessionSignal(sessionId, signal) ?? null;
      if (mapped) bridge?.reportSignal(mapped.sessionId, mapped.signal);
    },
  });
  sink = new EngineCommandSinkAdapter(engine);
  bridge = options.session
    ? new StreamEngineBridge(
        options.session,
        sink,
        options.virtualDisplay?.commands,
        (sourceId, document, isCurrent) =>
          isHostLocked()
            ? Promise.resolve({ status: "denied", code: "STREAM_ACCESS_DENIED" })
            : options.registry.launch(
                sourceId,
                () => !isHostLocked() && isCurrent?.() !== false,
                document,
              ),
      )
    : null;
  bridge?.start({
    sources: options.registry.list(),
    desktopScreens: options.registry.listDesktopScreens(),
    ...(options.virtualDisplay ? { virtualDisplay: options.virtualDisplay.capability } : {}),
    capabilities,
    ...(iceServers.length > 0 ? { iceServers: [...iceServers] } : {}),
  });
  return {
    engine,
    bridge,
    close: async () => {
      bridge?.stop();
      elevated?.close();
      closeGamepad(gamepad);
      await engine.close();
      for (const session of ownerDesktops.values()) session.close();
      ownerDesktops.clear();
      input.close?.();
      windowSizes.close();
    },
  };
}
