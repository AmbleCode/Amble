import { configuredAppLauncher } from "./app-launcher.js";
import { desktopCapturer, ipcMain, screen, systemPreferences, type WebContents } from "electron";
import log from "electron-log/main";
import { z } from "zod";
import { RemoteDesktopStreamAppSchema } from "@getpaseo/protocol/host-settings";
import { StreamIceServerSchema } from "@getpaseo/protocol/remote-desktop";
import { resolveDesktopDaemonStatus } from "../../../daemon/daemon-manager.js";
import type { CaptureSourceDescriptor } from "./capture-targets.js";
import { createCaptureTargetResolver, createCaptureTargetsResolver } from "./capture-targets.js";
import { resolveConfiguredAppIcon } from "./app-icons.js";
import { createDesktopStreamHost } from "./desktop-stream-host.js";
import { matchDesktopScreens, matchWindowsDesktopScreens } from "./desktop-screens.js";
import type { EngineBridgeInbound, EngineBridgeOutbound } from "./engine-bridge.js";
import { createStreamRelayHostService } from "./host-service.js";
import { createNativeVirtualDisplay } from "./virtual-display/index.js";
import { runVirtualDisplaySetup } from "./virtual-display/windows-setup.js";
import type { StreamRelayBridgeSession, StreamRelayHostService } from "./host-service.js";

/**
 * Electron glue for the stream-relay renderer bridge.
 *
 * The renderer owns the authenticated daemon session; the engine (capture,
 * input, bridge) lives in the main process. The renderer starts the host for
 * the desktop-managed daemon, forwards `stream.engine.*` daemon commands here,
 * and writes the outbound engine messages back to its daemon session. Main
 * verifies the caller is a trusted app window and that the announced server id
 * is this desktop's own daemon before any engine is constructed.
 */

export const STREAM_RELAY_MESSAGE_EVENT = "stream-relay-message";
export const STREAM_RELAY_START_COMMAND = "lyre:stream-relay:start";
export const STREAM_RELAY_UPDATE_COMMAND = "lyre:stream-relay:update";
export const STREAM_RELAY_FORWARD_COMMAND = "lyre:stream-relay:forward";
export const STREAM_RELAY_STOP_COMMAND = "lyre:stream-relay:stop";
export const STREAM_RELAY_STATUS_COMMAND = "lyre:stream-relay:status";
export const VIRTUAL_DISPLAY_SETUP_COMMAND = "lyre:virtual-display:setup";

const streamAppsSchema = z.array(RemoteDesktopStreamAppSchema).max(64);
const streamIceServersSchema = z.array(StreamIceServerSchema).max(8);
const startInputSchema = z.object({
  serverId: z.string().min(1).max(200),
  apps: streamAppsSchema,
  iceServers: streamIceServersSchema.optional(),
});
const updateInputSchema = z.object({
  apps: streamAppsSchema,
  iceServers: streamIceServersSchema.optional(),
});

class StreamRelayWindowSession implements StreamRelayBridgeSession {
  private listener: ((message: EngineBridgeInbound) => void) | null = null;

  constructor(private readonly sendToWindow: (message: EngineBridgeOutbound) => void) {}

  send(message: EngineBridgeOutbound): void {
    this.sendToWindow(message);
  }

  onMessage(listener: (message: EngineBridgeInbound) => void): () => void {
    this.listener = listener;
    return () => {
      if (this.listener === listener) this.listener = null;
    };
  }

  deliver(message: EngineBridgeInbound): void {
    this.listener?.(message);
  }

  dispose(): void {
    this.listener = null;
  }
}

export interface RegisterStreamRelayIpcOptions {
  isTrustedRequest(event: Electron.IpcMainInvokeEvent): boolean;
  /** Test seam; production constructs the engine host over Electron. */
  service?: StreamRelayHostService;
  /** Test seam; production reads the desktop-managed daemon status. */
  resolveLocalServerId?: () => Promise<string | null>;
  nativeInputAllowed?: boolean;
  virtualDisplaysAllowed?: boolean;
}

export function registerStreamRelayIpc(
  options: RegisterStreamRelayIpcOptions,
): () => Promise<void> {
  const service =
    options.service ??
    createStreamRelayHostService({
      resolveCaptureTarget: createCaptureTargetResolver(listElectronCaptureSources),
      resolveCaptureTargets: createCaptureTargetsResolver(listElectronCaptureSources),
      resolveAppIcon: resolveConfiguredAppIcon,
      appLauncher: configuredAppLauncher,
      listDesktopScreens: listElectronDesktopScreens,
      createVirtualDisplay:
        options.virtualDisplaysAllowed === false
          ? undefined
          : (onUnavailable) =>
              createNativeVirtualDisplay({
                windowsBackend: "vdd",
                screenCaptureGranted: () => {
                  try {
                    return systemPreferences.getMediaAccessStatus("screen") === "granted";
                  } catch {
                    return false;
                  }
                },
                listScreens: async () =>
                  (await listElectronDesktopScreens()).map(({ descriptor }) => ({
                    id: descriptor.id,
                  })),
                onUnavailable,
              }),
      createHost: (input) =>
        createDesktopStreamHost({ ...input, nativeInputAllowed: options.nativeInputAllowed }),
      onError: (error) => log.error("[stream-relay] host error", error),
      onScreenTopologyChange: subscribeToScreenTopology,
    });
  const resolveLocalServerId = options.resolveLocalServerId ?? resolveLocalOwnerServerId;
  const sessions = new Map<number, StreamRelayWindowSession>();
  const observed = new Set<number>();
  let ownerId: number | null = null;
  let closing = false;
  let pendingLifecycle: Promise<void> = Promise.resolve();

  // A window's delayed start/stop must never retire a replacement window's host.
  const serializeLifecycle = (operation: () => Promise<void>): Promise<void> => {
    const task = pendingLifecycle.then(operation);
    pendingLifecycle = task.catch(() => undefined);
    return task;
  };

  const requireTrusted = (event: Electron.IpcMainInvokeEvent): void => {
    if (!options.isTrustedRequest(event)) throw new Error("STREAM_RELAY_UNTRUSTED_SENDER");
  };

  const releaseWindow = (webContentsId: number, reason: string): void => {
    log.info("[stream-relay] window released", {
      webContentsId,
      reason,
      wasOwner: ownerId === webContentsId,
    });
    observed.delete(webContentsId);
    const session = sessions.get(webContentsId);
    sessions.delete(webContentsId);
    session?.dispose();
    if (ownerId !== webContentsId) return;
    ownerId = null;
    void serializeLifecycle(() => service.stop()).catch(() => undefined);
  };

  const watchWindow = (sender: WebContents): void => {
    if (observed.has(sender.id)) return;
    observed.add(sender.id);
    sender.once("destroyed", () => releaseWindow(sender.id, "destroyed"));
    sender.on("did-start-navigation", (_event, _url, isSameDocument, isMainFrame) => {
      if (isMainFrame && !isSameDocument) releaseWindow(sender.id, "navigation");
    });
  };

  ipcMain.handle(STREAM_RELAY_START_COMMAND, async (event, rawInput: unknown) => {
    requireTrusted(event);
    const input = startInputSchema.parse(rawInput);
    const localServerId = await resolveLocalServerId();
    if (!localServerId || input.serverId !== localServerId) {
      throw new Error("STREAM_RELAY_LOCAL_OWNER_REQUIRED");
    }
    const sender = event.sender;
    if (closing || sender.isDestroyed()) return { ok: false };
    // Other trusted windows may wait for ownership; they cannot replace a live
    // engine during their liveness poll and end every paired phone's capture.
    if (ownerId !== null && ownerId !== sender.id) return { ok: false };
    if (sessions.has(sender.id)) {
      await pendingLifecycle;
      if (closing || ownerId !== sender.id) return { ok: false };
      if (service.isActive()) return { ok: true };
      sessions.get(sender.id)?.dispose();
      sessions.delete(sender.id);
    }
    log.info("[stream-relay] start", { senderId: sender.id, apps: input.apps.length });
    const session = new StreamRelayWindowSession((message) => {
      if (!sender.isDestroyed()) {
        sender.send(`paseo:event:${STREAM_RELAY_MESSAGE_EVENT}`, message);
      }
    });
    sessions.set(sender.id, session);
    // Reserve before startup awaits. The engine's registration response can
    // arrive before enumeration/start completes and belongs to this sender.
    ownerId = sender.id;
    watchWindow(sender);
    try {
      await serializeLifecycle(async () => {
        if (closing || sessions.get(sender.id) !== session) return;
        await service.start({
          session,
          apps: input.apps,
          ...(input.iceServers !== undefined ? { iceServers: input.iceServers } : {}),
        });
      });
    } catch (error) {
      log.warn("[stream-relay] start failed", error);
      if (sessions.get(sender.id) === session) {
        sessions.delete(sender.id);
        if (ownerId === sender.id) ownerId = null;
      }
      session.dispose();
      throw error;
    }
    if (closing || sessions.get(sender.id) !== session) return { ok: false };
    log.info("[stream-relay] started", { ownerId: sender.id });
    return { ok: true };
  });

  ipcMain.handle(STREAM_RELAY_UPDATE_COMMAND, async (event, rawInput: unknown) => {
    requireTrusted(event);
    const input = updateInputSchema.parse(rawInput);
    log.info("[stream-relay] update", {
      senderId: event.sender.id,
      ownerId,
      apps: input.apps.length,
    });
    if (ownerId !== event.sender.id) return { ok: false };
    await service.update(input.apps, input.iceServers);
    return { ok: true };
  });

  ipcMain.handle(STREAM_RELAY_FORWARD_COMMAND, (event, message: unknown) => {
    requireTrusted(event);
    const type =
      message && typeof message === "object" && "type" in message
        ? String((message as { type: unknown }).type)
        : "unknown";
    const accepted = ownerId === event.sender.id;
    // Input and its confirmations arrive many times a second, and the file
    // transport writes synchronously on this process, so each line delays the next.
    const frequent = [
      "stream.engine.input.request",
      "stream.engine.input.lease",
      "stream.engine.agent-input.request",
    ];
    if (!frequent.includes(type))
      log.info("[stream-relay] forward", { senderId: event.sender.id, ownerId, type, accepted });
    if (!accepted) return { ok: false };
    service.forward(message);
    return { ok: true };
  });

  ipcMain.handle(STREAM_RELAY_STOP_COMMAND, async (event) => {
    requireTrusted(event);
    log.info("[stream-relay] stop", { senderId: event.sender.id, ownerId });
    if (ownerId === event.sender.id) {
      ownerId = null;
      sessions.get(event.sender.id)?.dispose();
      sessions.delete(event.sender.id);
      await serializeLifecycle(() => service.stop());
    }
    return { ok: true };
  });

  ipcMain.handle(STREAM_RELAY_STATUS_COMMAND, (event) => {
    requireTrusted(event);
    return { active: ownerId === event.sender.id && service.isActive() };
  });

  // Explicit, person-initiated setup. Windows shows its own consent prompt; one run at a time.
  let setupInFlight: ReturnType<typeof runVirtualDisplaySetup> | null = null;
  ipcMain.handle(VIRTUAL_DISPLAY_SETUP_COMMAND, async (event) => {
    requireTrusted(event);
    if (options.virtualDisplaysAllowed === false)
      return { status: "unsupported", reason: "platform" };
    setupInFlight ??= runVirtualDisplaySetup().finally(() => {
      setupInFlight = null;
    });
    return setupInFlight;
  });

  return async () => {
    closing = true;
    for (const session of sessions.values()) session.dispose();
    sessions.clear();
    observed.clear();
    ownerId = null;
    await serializeLifecycle(() => service.stop());
    ipcMain.removeHandler(STREAM_RELAY_START_COMMAND);
    ipcMain.removeHandler(STREAM_RELAY_UPDATE_COMMAND);
    ipcMain.removeHandler(STREAM_RELAY_FORWARD_COMMAND);
    ipcMain.removeHandler(STREAM_RELAY_STOP_COMMAND);
    ipcMain.removeHandler(STREAM_RELAY_STATUS_COMMAND);
    ipcMain.removeHandler(VIRTUAL_DISPLAY_SETUP_COMMAND);
  };
}

/**
 * Electron display events that can invalidate a captured screen's geometry.
 *
 * `display-metrics-changed` covers a scale or resolution change on a display
 * that is still attached, and `display-removed` / `display-added` cover a
 * reconfiguration. The host service invalidates every bound screen target
 * before it re-enumerates, so no input is injected through stale bounds while
 * the new geometry is still being resolved.
 */
function subscribeToScreenTopology(listener: () => void): () => void {
  // Separate typed calls: Electron's `Screen` overloads are per event name, so
  // a union-keyed loop does not type-check.
  screen.on("display-metrics-changed", listener);
  screen.on("display-added", listener);
  screen.on("display-removed", listener);
  return () => {
    screen.removeListener("display-metrics-changed", listener);
    screen.removeListener("display-added", listener);
    screen.removeListener("display-removed", listener);
  };
}

async function resolveLocalOwnerServerId(): Promise<string | null> {
  const status = await resolveDesktopDaemonStatus();
  const serverId = status.serverId.trim();
  return serverId.length > 0 ? serverId : null;
}

async function listElectronCaptureSources(): Promise<CaptureSourceDescriptor[]> {
  const sources = await desktopCapturer.getSources({
    types: ["window", "screen"],
    fetchWindowIcons: true,
    thumbnailSize: { width: 0, height: 0 },
  });
  return sources.map((source) => {
    const descriptor: CaptureSourceDescriptor = { id: source.id, name: source.name };
    if (source.id.startsWith("window:") && source.appIcon && !source.appIcon.isEmpty()) {
      try {
        const png = source.appIcon.resize({ width: 48, height: 48 }).toPNG();
        if (png.length > 0 && png.length <= 24_000)
          descriptor.iconPngDataUrl = `data:image/png;base64,${png.toString("base64")}`;
      } catch {
        // An icon is optional; a bad native image must not hide the saved app.
      }
    }
    return descriptor;
  });
}

async function listElectronDesktopScreens() {
  if (process.platform !== "win32" && process.platform !== "darwin") return [];
  let permission = "unknown";
  try {
    permission =
      process.platform === "darwin"
        ? systemPreferences.getMediaAccessStatus("screen")
        : "not-applicable";
    const sources = await desktopCapturer
      .getSources({
        types: ["screen"],
        thumbnailSize: { width: 0, height: 0 },
      })
      .catch((error: unknown) => {
        if (process.platform !== "win32") throw error;
        return [];
      });
    const discovery =
      process.platform === "win32"
        ? matchWindowsDesktopScreens({
            sources,
            displays: screen.getAllDisplays(),
            dipToScreenPoint: (point) => screen.dipToScreenPoint(point),
          })
        : matchDesktopScreens({
            sources,
            displays: screen.getAllDisplays(),
            platform: process.platform,
            dipToScreenPoint: (point) => screen.dipToScreenPoint(point),
          });
    log.debug("[stream-relay] screen discovery", {
      permission,
      sourceCount: discovery.sourceCount,
      displayCount: discovery.displayCount,
      matchedCount: discovery.screens.length,
      unmatchedSourceCount: discovery.unmatchedSourceCount,
      singleDisplayFallback: discovery.singleDisplayFallback,
    });
    return discovery.screens;
  } catch {
    log.warn("[stream-relay] screen discovery failed", {
      permission,
      code: "CAPTURE_SOURCE_QUERY_FAILED",
    });
    return [];
  }
}
