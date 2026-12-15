import { BrowserWindow, clipboard, desktopCapturer, screen, systemPreferences } from "electron";
import { AgentInput } from "./agent-input.js";
import { createNativeClipboardAdapter, type NativeClipboardAdapter } from "./native-clipboard.js";
import { createStillCapture } from "./still-capture.js";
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
import { createWindowsInputSink } from "./input-windows.js";
import { createWindowsWindowSizeController } from "./window-size-windows.js";
import { createMacInputSink } from "./input-macos.js";
import type { StreamSourceRegistry } from "./source-registry.js";
import type { EngineVirtualDisplayCommands } from "./engine-bridge.js";
import type { StreamVirtualDisplayCapability } from "@getpaseo/protocol/whole-desktop";
import type { StreamCapturePipeline } from "./engine.js";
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

/** Linux has no session-bound EIS input path yet; never select SendInput there. */
export function createHostInputSink(platform: NodeJS.Platform): CaptureInputSink {
  if (platform === "darwin") return createMacInputSink();
  if (platform === "win32") return createWindowsInputSink();
  return unavailableInputSink();
}

function hostCapabilities(
  options: DesktopStreamHostOptions,
  platform: NodeJS.Platform,
  nativeInputAllowed: boolean,
): StreamHostCapabilities {
  const capabilities: StreamHostCapabilities = {
    ...(options.capabilities ?? {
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
  capabilities.nativeClipboard =
    nativeInputAllowed &&
    (platform === "win32" || platform === "darwin") &&
    options.capabilities?.nativeClipboard !== false;
  if (!nativeInputAllowed) {
    delete capabilities.pointerSpace;
    delete capabilities.textInput;
  }
  // ADR-0165: agent input uses the same OS adapters, so the same editions and platforms.
  capabilities.nativeAgentInput =
    nativeInputAllowed && (platform === "win32" || platform === "darwin");
  capabilities.appDocumentLaunch = true;
  if (platform === "win32" || platform === "darwin") capabilities.liveBitrateUpdate = true;
  if (nativeInputAllowed && (platform === "win32" || platform === "darwin"))
    capabilities.directInput = true;
  return capabilities;
}

/** Any visible Amble window touching the display. A display that cannot be found counts as yes. */
function isAmbleOnDisplay(displayId: string): boolean {
  const bounds = screen.getAllDisplays().find((entry) => String(entry.id) === displayId)?.bounds;
  if (!bounds) return true;
  return BrowserWindow.getAllWindows().some((window) => {
    if (window.isDestroyed() || !window.isVisible() || window.isMinimized()) return false;
    const rect = window.getBounds();
    return (
      rect.x < bounds.x + bounds.width &&
      rect.x + rect.width > bounds.x &&
      rect.y < bounds.y + bounds.height &&
      rect.y + rect.height > bounds.y
    );
  });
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
  const pipeline: StreamCapturePipeline = {
    supportsLiveBitrate: (sourceId) => electronPipeline.supportsLiveBitrate(sourceId),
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
  // ADR-0165. The plain sink, never the secure-desktop route: an agent cannot reach that desktop.
  const agentInput =
    capabilities.nativeAgentInput === true
      ? new AgentInput({
          sink: input,
          resolveScreen: (sourceId) => {
            if (!options.registry.listDesktopScreens().some((entry) => entry.id === sourceId))
              return null;
            const target = options.registry.resolveTarget(sourceId);
            return target?.displayId && target.screenBounds
              ? { displayId: target.displayId, screenBounds: target.screenBounds }
              : null;
          },
          // Whatever the unattended setting says: an agent never acts on a locked computer.
          locked: isHostLocked,
          ambleOnDisplay: isAmbleOnDisplay,
          ambleFocused: () => BrowserWindow.getFocusedWindow() !== null,
          cursorDisplayId: () =>
            String(screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).id),
          onHeld: (sourceId) => bridge?.reportAgentInputHeld(sourceId),
        })
      : undefined;
  const engine = new DesktopStreamEngine({
    ...(agentInput ? { agentInput } : {}),
    directory: {
      list: () => options.registry.list(),
      has: (sourceId) => options.registry.has(sourceId),
    },
    capabilities,
    resizeAllowed: () => !isHostLocked(),
    bitrateAllowed: (sourceId, allowLockedDesktop) =>
      (!isHostLocked() || (platform === "darwin" && allowLockedDesktop)) &&
      options.registry.listDesktopScreens().some((screen) => screen.id === sourceId),
    clipboard: createNativeClipboardAdapter(options.clipboard ?? clipboard),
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
      await engine.close();
      for (const session of ownerDesktops.values()) session.close();
      ownerDesktops.clear();
      input.close?.();
      windowSizes.close();
    },
  };
}
