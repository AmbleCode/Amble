import {
  StreamEngineDaemonMessageSchema,
  type StreamEngineDaemonMessage,
} from "@getpaseo/protocol/stream-engine";
import type { StreamIceServer } from "@getpaseo/protocol/remote-desktop";
import type {
  StreamDesktopScreen,
  StreamVirtualDisplayCapability,
  StreamVirtualDisplayCreateResult,
  StreamVirtualDisplaySelection,
  StreamVirtualDisplayRemoveResult,
} from "@getpaseo/protocol/whole-desktop";
import { supportsVirtualDisplaySelection } from "@getpaseo/protocol/whole-desktop";
import type { EngineBridgeSession } from "./engine-bridge.js";
import type { EngineVirtualDisplayCommands } from "./engine-bridge.js";
import type { DesktopStreamHost } from "./desktop-stream-host.js";
import type { StreamCapturePipeline } from "./engine.js";
import type { ResolveCaptureTargets } from "./capture-targets.js";
import {
  VIRTUAL_DISPLAY_MODES,
  type NativeVirtualDisplay,
  type VirtualDisplayLease,
  type VirtualDisplaySelection,
  type VirtualDisplayUnavailableReason,
} from "./virtual-display/native.js";
import {
  StreamSourceRegistry,
  type CaptureTarget,
  type ConfiguredStreamApp,
} from "./source-registry.js";

/**
 * Owns the desktop host for one local daemon session: refreshes the source
 * registry from configured apps, constructs the host (engine + capture window
 * factory + input sink + bridge), routes daemon commands into the active
 * session, and retires the previous host when a new session starts.
 *
 * The session is the renderer relay: outbound engine messages travel to the
 * renderer window that started the bridge, which writes them to the daemon.
 * Forwarded commands are validated here, so a compromised or buggy renderer
 * cannot inject arbitrary session messages through the engine path.
 */

export interface StreamRelayBridgeSession extends EngineBridgeSession {
  /** Routes one validated daemon command to the active bridge listener. */
  deliver(message: StreamEngineDaemonMessage): void;
}

export interface StreamRelayHostServiceOptions {
  resolveCaptureTarget(app: ConfiguredStreamApp): Promise<CaptureTarget | null>;
  resolveCaptureTargets?: ResolveCaptureTargets;
  appLauncher?: ConstructorParameters<typeof StreamSourceRegistry>[3];
  resolveAppIcon?(app: ConfiguredStreamApp): Promise<string | null>;
  listDesktopScreens?: () => Promise<{ descriptor: StreamDesktopScreen; target: CaptureTarget }[]>;
  createVirtualDisplay?: (onUnavailable: (ownedId: string) => void) => NativeVirtualDisplay;
  /**
   * Screen-topology change signal, typically Electron's `screen` display
   * events. A topology event makes every bound screen's captured geometry
   * untrustworthy, so the registry is invalidated before any enumeration runs
   * and input is denied until a fresh exact enumeration confirms it again.
   * Optional: a host without it keeps the current behavior.
   */
  onScreenTopologyChange?: (listener: () => void) => () => void;
  createHost(input: {
    registry: StreamSourceRegistry;
    session: EngineBridgeSession;
    /** COMPAT(streamIce): added 2026-09-21. */
    iceServers?: readonly StreamIceServer[];
    virtualDisplay?: {
      capability: StreamVirtualDisplayCapability;
      commands: EngineVirtualDisplayCommands;
    };
    portalPipeline?: StreamCapturePipeline;
  }): DesktopStreamHost;
  onError?(error: unknown): void;
}

export interface StreamRelayHostService {
  start(input: {
    session: StreamRelayBridgeSession;
    apps: readonly ConfiguredStreamApp[];
    /** COMPAT(streamIce): added 2026-09-21. */
    iceServers?: readonly StreamIceServer[];
  }): Promise<void>;
  update(
    apps: readonly ConfiguredStreamApp[],
    iceServers?: readonly StreamIceServer[],
  ): Promise<void>;
  forward(message: unknown): void;
  stop(): Promise<void>;
  isActive(): boolean;
}

interface ActiveHost {
  host: DesktopStreamHost;
  session: StreamRelayBridgeSession;
  registry: StreamSourceRegistry;
  virtual: NativeVirtualDisplay | null;
  virtualCapability: StreamVirtualDisplayCapability | null;
  virtualBusy: boolean;
  /** Removes this host's screen-topology subscription, if it has one. */
  offTopology?: () => void;
  /** Monotonic screen-refresh generation; a stale refresh never applies. */
  screenGeneration: number;
  /** Latest mapping work; creation must wait for a superseding topology refresh. */
  screenRefresh: Promise<void>;
}

/**
 * Approves a requested mode against the advertised capability. A named mode
 * must be both a canonical entry and advertised; `automatic` needs the host
 * opt-in. Anything unrecognised fails closed.
 */
function approveVirtualMode(
  capability: StreamVirtualDisplayCapability,
  mode: StreamVirtualDisplaySelection,
): VirtualDisplaySelection | null {
  if ("kind" in mode) {
    if (mode.kind === "automatic") return capability.automaticMode ? mode : null;
    return supportsVirtualDisplaySelection(capability, mode) ? mode : null;
  }
  const matches = (item: { width: number; height: number; refreshHz: number }) =>
    item.width === mode.width && item.height === mode.height && item.refreshHz === mode.refreshHz;
  const canonical = VIRTUAL_DISPLAY_MODES.find(matches);
  return canonical && capability.modes.some(matches) ? canonical : null;
}

/**
 * Maps a failed probe onto the advertised capability. Only an unsupported
 * platform is a permanent host property; everything else needs setup or is
 * transient and may succeed on a later probe.
 */
function unavailableCapability(
  reason: VirtualDisplayUnavailableReason,
): Pick<StreamVirtualDisplayCapability, "state" | "reason"> {
  if (reason === "unsupported-platform")
    return { state: "unsupported", reason: "platform-unsupported" };
  if (reason === "capture-permission-required")
    return { state: "setup-required", reason: "permission-required" };
  if (reason === "capture-unavailable")
    return { state: "setup-required", reason: "capture-unavailable" };
  return { state: "setup-required", reason: "adapter-unavailable" };
}

function virtualDisplayCapability(
  probe: Awaited<ReturnType<NativeVirtualDisplay["probe"]>>,
): StreamVirtualDisplayCapability {
  return probe.supported
    ? {
        state: "ready",
        modes: [...probe.modes],
        maxDisplays: 1,
        ...(probe.automaticMode ? { automaticMode: true as const } : {}),
        ...(probe.customMode ? { customMode: probe.customMode } : {}),
        ...(probe.customRefreshRate ? { customRefreshRate: probe.customRefreshRate } : {}),
      }
    : { ...unavailableCapability(probe.reason), modes: [], maxDisplays: 1 };
}

export function createStreamRelayHostService(
  options: StreamRelayHostServiceOptions,
): StreamRelayHostService {
  let active: ActiveHost | null = null;
  let pendingUpdate: Promise<void> = Promise.resolve();

  const report = (error: unknown) => {
    options.onError?.(error);
  };

  const registration = (current: ActiveHost) => ({
    sources: current.registry.list(),
    desktopScreens: current.registry.listDesktopScreens(),
    capabilities: current.host.engine.getCapabilities(),
    ...(current.virtualCapability ? { virtualDisplay: current.virtualCapability } : {}),
  });

  async function refreshVirtualCapability(current: ActiveHost): Promise<void> {
    const virtual = current.virtual;
    const previous = current.virtualCapability;
    // An owned display keeps its lease and removal authority. Probing during
    // create/remove can also race native helper cleanup; wait for an idle update.
    if (!virtual || current.virtualBusy || virtual.current()) return;
    let next: StreamVirtualDisplayCapability;
    try {
      next = virtualDisplayCapability(await virtual.probe());
    } catch (error) {
      report(error);
      next = virtualDisplayCapability({ supported: false, reason: "helper-failed" });
    }
    // A stopped/replaced host or a completed create/remove owns newer state.
    // Never apply the late probe over that state, even if its lease is gone.
    if (
      active !== current ||
      current.virtualCapability !== previous ||
      current.virtualBusy ||
      virtual.current()
    )
      return;
    current.virtualCapability = next;
  }

  /**
   * Re-enumerates screens and republishes the registry.
   *
   * `current.screenGeneration` is captured before the await and checked after,
   * so a slow enumeration from an earlier topology event can never publish its
   * stale geometry over a newer one. A discovery failure is not proof that an
   * owned macOS screen vanished, so an empty result stays as damaging as it was:
   * it publishes nothing new and the registry stays invalid.
   */
  async function refreshScreens(current: ActiveHost): Promise<void> {
    const generation = ++current.screenGeneration;
    // Invalidate first: subscribers must see uncertainty before the await, not
    // after the fresh geometry arrives.
    current.registry.invalidateDesktopScreens();
    const refresh = refreshScreenMapping(current, generation);
    current.screenRefresh = refresh;
    let pending = refresh;
    await pending;
    // A display-added/metrics event can overtake the create's own enumeration.
    // Discarding the older snapshot is correct, but creation still needs the
    // latest exact mapping before checking and acknowledging its virtual screen.
    while (pending !== current.screenRefresh) {
      if (active !== current) return;
      pending = current.screenRefresh;
      await pending;
    }
  }

  function isCurrentScreenRefresh(current: ActiveHost, generation: number): boolean {
    return active === current && current.screenGeneration === generation;
  }

  async function refreshScreenMapping(current: ActiveHost, generation: number): Promise<void> {
    // A discovery failure is not proof that an owned macOS screen vanished.
    const screens = (await options.listDesktopScreens?.()) ?? [];
    if (!isCurrentScreenRefresh(current, generation)) return;
    current.virtual?.observeOsScreens(screens.map((screen) => screen.descriptor.id));
    const owned = current.virtual?.current();
    // A helper process can survive a macOS display reconfiguration while its
    // screen has vanished. Never keep advertising an uncapturable display.
    if (
      owned &&
      !owned.portal &&
      !screens.some(
        (screen) =>
          screen.descriptor.id === owned.osScreenId &&
          screen.target.displayId !== undefined &&
          screen.descriptor.id === `desktop-screen-${screen.target.displayId}`,
      )
    ) {
      await current.host.engine.closeSourceSessions(owned.screenId);
      if (!isCurrentScreenRefresh(current, generation)) return;
      await current.virtual?.destroy(owned.ownedId);
      if (!isCurrentScreenRefresh(current, generation)) return;
    }
    const currentOwned = current.virtual?.current();
    const ownedScreenId = currentOwned?.screenId;
    const excluded = new Set(current.virtual?.excludedOsScreenIds() ?? []);
    const listedScreens = screens
      .filter(
        (screen) =>
          !excluded.has(screen.descriptor.id) ||
          (!currentOwned?.portal && screen.descriptor.id === currentOwned?.osScreenId),
      )
      .map((screen) => ({
        descriptor: {
          ...screen.descriptor,
          ...(!currentOwned?.portal && screen.descriptor.id === currentOwned?.osScreenId
            ? { id: currentOwned.screenId, kind: "virtual" as const }
            : {}),
        },
        target: screen.target,
      }));
    if (currentOwned?.portal) {
      listedScreens.push({
        descriptor: {
          id: currentOwned.screenId,
          kind: "virtual",
          label: "Virtual Screen",
          width: currentOwned.portal.width,
          height: currentOwned.portal.height,
        },
        target: {
          rawSourceId: `portal:${currentOwned.portal.leaseId}`,
          portalLeaseId: currentOwned.portal.leaseId,
        },
      });
    }
    current.registry.setDesktopScreens(listedScreens);
    if (current.virtualCapability) {
      current.virtualCapability = {
        ...current.virtualCapability,
        ...(ownedScreenId ? { activeScreenId: ownedScreenId } : { activeScreenId: undefined }),
      };
    }
  }

  const unavailable = async (virtual: NativeVirtualDisplay): Promise<void> => {
    const current = active;
    if (!current || current.virtual !== virtual) return;
    const previous = current.virtualCapability?.activeScreenId;
    if (previous) await current.host.engine.closeSourceSessions(previous);
    await refreshScreens(current);
    current.host.bridge?.updateRegistration(registration(current));
  };

  const createVirtual = async (
    current: ActiveHost,
    mode: StreamVirtualDisplaySelection,
  ): Promise<StreamVirtualDisplayCreateResult> => {
    if (active !== current || !current.virtual || current.virtualCapability?.state !== "ready")
      return { status: "denied", code: "STREAM_UNAVAILABLE", reason: "not-ready" };
    const approved = approveVirtualMode(current.virtualCapability, mode);
    if (!approved) return { status: "denied", code: "STREAM_UNAVAILABLE", reason: "invalid-mode" };
    if (current.virtualBusy || current.virtual.current())
      return { status: "denied", code: "STREAM_DESKTOP_BUSY", reason: "busy" };
    current.virtualBusy = true;
    let created: VirtualDisplayLease | null = null;
    try {
      const createdResult = await current.virtual.create(approved);
      created = createdResult;
      if (active !== current) {
        await current.virtual.destroy(createdResult.ownedId);
        return { status: "denied", code: "STREAM_UNAVAILABLE", reason: "not-ready" };
      }
      await refreshScreens(current);
      if (active !== current) {
        await current.virtual.destroy(createdResult.ownedId);
        return { status: "denied", code: "STREAM_UNAVAILABLE", reason: "not-ready" };
      }
      const listed = current.registry
        .listDesktopScreens()
        .some((screen) => screen.id === createdResult.screenId && screen.kind === "virtual");
      const acknowledged =
        listed && (await current.host.bridge?.updateRegistrationAndWait(registration(current)));
      if (!acknowledged) {
        await current.virtual.destroy(createdResult.ownedId);
        await refreshScreens(current);
        current.host.bridge?.updateRegistration(registration(current));
        return { status: "denied", code: "STREAM_UNAVAILABLE", reason: "create-failed" };
      }
      return { status: "created", screenId: createdResult.screenId };
    } catch (error) {
      report(error);
      if (created) {
        await current.virtual.destroy(created.ownedId).catch(report);
        if (active === current) {
          await refreshScreens(current).catch(report);
          current.host.bridge?.updateRegistration(registration(current));
        }
      }
      return { status: "denied", code: "STREAM_UNAVAILABLE", reason: "create-failed" };
    } finally {
      current.virtualBusy = false;
    }
  };

  const removeVirtual = async (
    current: ActiveHost,
    screenId: string,
  ): Promise<StreamVirtualDisplayRemoveResult> => {
    const owned = current.virtual?.current();
    if (active !== current || !owned || owned.screenId !== screenId)
      return { status: "denied", code: "STREAM_UNAVAILABLE", reason: "not-owned" };
    if (current.virtualBusy)
      return { status: "denied", code: "STREAM_DESKTOP_BUSY", reason: "busy" };
    current.virtualBusy = true;
    try {
      await current.host.engine.closeSourceSessions(screenId);
      if (!(await current.virtual!.destroy(owned.ownedId)))
        return { status: "denied", code: "STREAM_UNAVAILABLE", reason: "not-ready" };
      await refreshScreens(current);
      const acknowledged = await current.host.bridge?.updateRegistrationAndWait(
        registration(current),
      );
      return acknowledged
        ? { status: "removed" }
        : { status: "denied", code: "STREAM_UNAVAILABLE", reason: "not-ready" };
    } finally {
      current.virtualBusy = false;
    }
  };

  async function stop(): Promise<void> {
    const current = active;
    active = null;
    if (!current) return;
    const { host } = current;
    // Stop watching before teardown so a late event cannot refresh a dead host.
    current.offTopology?.();
    current.offTopology = undefined;
    try {
      // Empty the daemon-side registry before the bridge goes away so a racing
      // open fails closed instead of waiting on a renderer that stopped
      // answering. Open sessions retire through `stream.engine.ended`.
      host.bridge?.updateRegistration({
        sources: [],
        desktopScreens: [],
        capabilities: host.engine.getCapabilities(),
      });
    } catch (error) {
      report(error);
    }
    current.registry.dispose();
    await host.close().catch(report);
    await current.virtual?.close().catch(report);
  }

  return {
    async start({ session, apps, iceServers }) {
      await stop();
      const registry = new StreamSourceRegistry(
        options.resolveCaptureTarget,
        options.resolveAppIcon,
        options.resolveCaptureTargets,
        options.appLauncher,
      );
      await registry.refresh(apps);
      let virtual: NativeVirtualDisplay | null = null;
      let virtualCapability: StreamVirtualDisplayCapability | null = null;
      if (options.createVirtualDisplay) {
        virtual = options.createVirtualDisplay((ownedId) => {
          if (virtual?.current()?.ownedId === ownedId) return;
          void unavailable(virtual!).catch(report);
        });
        virtualCapability = virtualDisplayCapability(await virtual.probe());
      }
      const initialScreens = (await options.listDesktopScreens?.().catch(() => [])) ?? [];
      virtual?.observeOsScreens(initialScreens.map((screen) => screen.descriptor.id));
      const excluded = new Set(virtual?.excludedOsScreenIds() ?? []);
      registry.setDesktopScreens(
        initialScreens.filter((screen) => !excluded.has(screen.descriptor.id)),
      );
      let record: ActiveHost | null = null;
      const commands: EngineVirtualDisplayCommands = {
        create: (mode) =>
          record
            ? createVirtual(record, mode)
            : Promise.resolve({
                status: "denied",
                code: "STREAM_UNAVAILABLE",
                reason: "not-ready",
              }),
        remove: (screenId) =>
          record
            ? removeVirtual(record, screenId)
            : Promise.resolve({
                status: "denied",
                code: "STREAM_UNAVAILABLE",
                reason: "not-ready",
              }),
      };
      record = {
        host: options.createHost({
          registry,
          session,
          ...(iceServers !== undefined ? { iceServers } : {}),
          ...(virtualCapability
            ? { virtualDisplay: { capability: virtualCapability, commands } }
            : {}),
          ...(virtual?.portalPipeline ? { portalPipeline: virtual.portalPipeline } : {}),
        }),
        session,
        registry,
        virtual,
        virtualCapability,
        virtualBusy: false,
        screenGeneration: 0,
        screenRefresh: Promise.resolve(),
      };
      active = record;
      // A topology event suspends every bound screen's input immediately and
      // then re-enumerates. Invalidation happens synchronously inside
      // `refreshScreens`, before its first await.
      record.offTopology = options.onScreenTopologyChange?.(() => {
        if (active !== record) return;
        void refreshScreens(record).catch(report);
      });
    },

    async update(apps, iceServers) {
      const current = active;
      if (!current) return;
      const update = pendingUpdate
        .catch(() => undefined)
        .then(async () => {
          if (active !== current) return;
          await current.registry.refresh(apps);
          if (active !== current) return;
          await refreshVirtualCapability(current);
          if (active !== current) return;
          await refreshScreens(current);
          if (active !== current) return;
          current.host.bridge?.updateRegistration({
            ...registration(current),
            ...(iceServers !== undefined ? { iceServers } : {}),
          });
          return undefined;
        });
      pendingUpdate = update;
      await update;
    },

    forward(message) {
      const current = active;
      if (!current) return;
      const parsed = StreamEngineDaemonMessageSchema.safeParse(message);
      if (!parsed.success) return;
      current.session.deliver(parsed.data);
    },

    stop,

    isActive: () => active !== null,
  };
}
