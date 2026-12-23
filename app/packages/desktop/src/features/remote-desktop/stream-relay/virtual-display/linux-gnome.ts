import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { access, constants } from "node:fs/promises";
import { join } from "node:path";
import { Readable, Writable } from "node:stream";
import { app } from "electron";
import log from "electron-log/main";
import { WindowCapturePipeline } from "../capture-window.js";
import { createElectronCaptureWindowFactory } from "../electron-capture-window.js";
import type { StreamCapturePipeline } from "../engine.js";
import { PortalFrameSource } from "./linux-portal-frame-source.js";
import { createPortalInputSink } from "./linux-portal-input.js";
import type {
  NativeVirtualDisplay,
  NativeVirtualDisplayOptions,
  VirtualDisplayLease,
  VirtualDisplaySelection,
} from "./native.js";

/** The portal child is an ordinary child process; only `run` mode owns extra pipes. */
type PortalChild = ChildProcess;
type PortalProbeOutcome = Awaited<ReturnType<NativeVirtualDisplay["probe"]>>;

/** Present pipes only: `ignore` and unopened descriptors must never look usable. */
function childReadable(child: PortalChild, index: number): Readable | null {
  const candidate = child.stdio[index];
  return candidate instanceof Readable ? candidate : null;
}

function childWritable(child: PortalChild, index: number): Writable | null {
  const candidate = child.stdio[index];
  return candidate instanceof Writable ? candidate : null;
}

interface PortalOwner {
  lease: VirtualDisplayLease & { portal: { leaseId: string; width: number; height: number } };
  child: PortalChild;
  frames: PortalFrameSource;
  input: ReturnType<typeof createPortalInputSink>;
}

export interface LinuxGnomeOptions extends NativeVirtualDisplayOptions {
  currentDesktop?: string;
  sessionType?: string;
  portalDirectory?: string;
  pythonPath?: string;
  /**
   * `monitor` asks the portal for one consented physical monitor instead of a virtual
   * output (ADR-0154). Nothing registers or advertises a monitor yet; the host
   * service still treats every portal lease as a virtual screen.
   */
  sourceType?: "virtual" | "monitor";
  spawnPortal?: (
    python: string,
    script: string,
    mode: "probe" | "run",
    sourceType?: "virtual" | "monitor",
  ) => PortalChild;
  executable?: (path: string) => Promise<boolean>;
}

function portalDirectory(): string {
  return app.isPackaged
    ? join(process.resourcesPath, "native-portal")
    : join(app.getAppPath(), "toolchain", "native-portal", "runtime");
}

function launch(
  python: string,
  script: string,
  mode: "probe" | "run",
  sourceType: "virtual" | "monitor" = "virtual",
): PortalChild {
  return spawn(python, sourceType === "monitor" ? [script, mode, "monitor"] : [script, mode], {
    shell: false,
    stdio:
      mode === "run"
        ? ["pipe", "pipe", "pipe", "pipe", "pipe", "pipe"]
        : ["pipe", "pipe", "pipe", "ignore", "ignore", "ignore"],
  });
}

const PORTAL_DIAGNOSTICS: Readonly<Record<string, string>> = {
  PORTAL_CONSENT_DENIED: "consent-denied",
  PORTAL_CONSENT_TIMEOUT: "consent-timeout",
  PORTAL_VIRTUAL_UNAVAILABLE: "portal-unsupported",
  PORTAL_MONITOR_UNAVAILABLE: "portal-unsupported",
  PORTAL_INPUT_DENIED: "input-denied",
  PORTAL_STREAM_SERIAL_MISSING: "stream-identity-missing",
  PORTAL_INPUT_MAPPING_MISSING: "input-mapping-missing",
  PORTAL_BRIDGE_MISSING: "runtime-dependency-missing",
  PORTAL_BRIDGE_FAILED: "bridge-start-failed",
};

/** Reads only one fixed status line. Child output and portal details never enter logs. */
function statusLine(
  pipe: Readable,
  child: ChildProcess,
  timeoutMs: number,
  signal: AbortSignal,
): Promise<string> {
  return new Promise((resolve, reject) => {
    let pending = "";
    let settled = false;
    const finish = (line: string | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      pipe.off("data", onData);
      pipe.off("close", onEnd);
      pipe.off("end", onEnd);
      child.off("error", onEnd);
      child.off("exit", onEnd);
      signal.removeEventListener("abort", onEnd);
      if (line !== null) resolve(line);
      else reject(new Error("PORTAL_STATUS_UNAVAILABLE"));
    };
    const onEnd = () => finish(null);
    const onData = (chunk: Buffer) => {
      pending += chunk.toString("utf8");
      if (pending.length > 64) return finish(null);
      const newline = pending.indexOf("\n");
      if (newline >= 0) finish(pending.slice(0, newline));
    };
    const timer = setTimeout(onEnd, timeoutMs);
    timer.unref?.();
    pipe.on("data", onData);
    pipe.once("close", onEnd);
    pipe.once("end", onEnd);
    child.once("error", onEnd);
    child.once("exit", onEnd);
    signal.addEventListener("abort", onEnd, { once: true });
    if (signal.aborted || child.exitCode !== null || child.signalCode !== null) onEnd();
  });
}

async function stopChild(child: ChildProcess): Promise<boolean> {
  if (child.exitCode !== null || child.signalCode !== null) return true;
  return new Promise<boolean>((resolve) => {
    let done = false;
    const timers: Array<ReturnType<typeof setTimeout>> = [];
    const detach = () => {
      for (const handle of timers) clearTimeout(handle);
      child.off("exit", onExit);
    };
    // Single owner of resolve: the exit, hard deadline or kill wins.
    const finish = (exited: boolean) => {
      if (done) return;
      done = true;
      detach();
      resolve(exited);
    };
    const onExit = () => finish(true);
    child.once("exit", onExit);
    const grace = setTimeout(() => {
      child.kill("SIGKILL");
    }, 2_000);
    const force = setTimeout(() => finish(false), 3_000);
    grace.unref?.();
    force.unref?.();
    timers.push(grace, force);
    try {
      child.stdin?.end();
    } catch {
      child.kill("SIGKILL");
    }
  });
}

/** Qualified GNOME/KDE Wayland candidates; the portal proves actual capabilities. */
export function createLinuxGnomeVirtualDisplay(options: LinuxGnomeOptions): NativeVirtualDisplay {
  const directory = options.portalDirectory ?? portalDirectory();
  const script = join(directory, "linux-gnome-portal.py");
  const media = join(directory, "amble-portal-media");
  const eis = join(directory, "amble-portal-eis");
  const python = options.pythonPath ?? "python3";
  const sourceType = options.sourceType ?? "virtual";
  const spawnOwner = (interpreter: string, entry: string, mode: "probe" | "run") =>
    (options.spawnPortal ?? launch)(interpreter, entry, mode, sourceType);
  const executable =
    options.executable ??
    (async (path: string) => {
      try {
        await access(path, constants.X_OK);
        return true;
      } catch {
        return false;
      }
    });
  let owner: PortalOwner | null = null;
  /** An unconfirmed exit must never allow a second consented virtual output. */
  const pendingChildren = new Set<PortalChild>();
  const diagnostics = new WeakMap<PortalChild, string>();
  let creating = false;
  let closed = false;
  let negotiating: {
    child: PortalChild;
    frames: PortalFrameSource | null;
    cancellation: AbortController;
  } | null = null;
  const retirements = new WeakMap<PortalChild, Promise<boolean>>();
  const probes = new Map<PortalChild, AbortController>();
  const exitedChildren = new WeakSet<PortalChild>();
  const failedChildren = new WeakSet<PortalChild>();
  const childLive = (child: PortalChild): boolean =>
    !closed &&
    !exitedChildren.has(child) &&
    !failedChildren.has(child) &&
    child.exitCode === null &&
    child.signalCode === null &&
    !child.killed;

  const watchChild = (child: PortalChild) => {
    let stderr = "";
    childReadable(child, 2)?.on("data", (chunk: Buffer) => {
      if (stderr.length >= 64) return;
      stderr += chunk.toString("ascii").slice(0, 64 - stderr.length);
      const line = stderr.split("\n", 1)[0];
      const reason = PORTAL_DIAGNOSTICS[line];
      if (reason) diagnostics.set(child, reason);
    });
    child.on("error", () => {
      failedChildren.add(child);
      if (owner?.child === child) retire(owner);
      else {
        pendingChildren.add(child);
        if (negotiating?.child === child) {
          negotiating.cancellation.abort();
          negotiating.frames?.close();
        }
      }
    });
    child.on("exit", () => {
      exitedChildren.add(child);
      if (owner?.child === child) retire(owner);
      else if (negotiating?.child === child) {
        negotiating.cancellation.abort();
        negotiating.frames?.close();
      }
      pendingChildren.delete(child);
      probes.delete(child);
    });
  };

  const retireChild = (child: PortalChild): Promise<boolean> => {
    const existing = retirements.get(child);
    if (existing) return existing;
    pendingChildren.add(child);
    const retirement = (exitedChildren.has(child) ? Promise.resolve(true) : stopChild(child)).then(
      (stopped) => {
        if (stopped) {
          pendingChildren.delete(child);
          probes.delete(child);
        }
        return stopped;
      },
    );
    retirements.set(child, retirement);
    return retirement;
  };

  const retire = (current: PortalOwner) => {
    if (owner !== current) return;
    owner = null;
    current.frames.close();
    current.input.close?.();
    void retireChild(current.child);
    options.onUnavailable?.(current.lease.ownedId);
  };

  /** The one live owner this source id names, or null; every bitrate and start check uses it. */
  const liveOwnerFor = (sourceId: string): PortalOwner | null =>
    owner && sourceId === owner.lease.screenId && childLive(owner.child) ? owner : null;

  const portalPipeline: StreamCapturePipeline = {
    supportsLiveBitrate: (sourceId) => liveOwnerFor(sourceId) !== null,
    start(request) {
      const current = liveOwnerFor(request.sourceId);
      if (!current) throw new Error("STREAM_UNAVAILABLE");
      const pipeline = new WindowCapturePipeline({
        windows: {
          // The portal frames feed the same capture page, so its sender-ceiling path applies.
          liveBitrateUpdate: true,
          create: () =>
            createElectronCaptureWindowFactory().create({ portalFrames: current.frames }),
        },
        input: current.input,
        resolveSource: (sourceId) =>
          owner === current && childLive(current.child) && sourceId === current.lease.screenId
            ? {
                rawSourceId: `portal:${current.lease.portal.leaseId}`,
                portalLeaseId: current.lease.portal.leaseId,
              }
            : null,
        authorizePortalLease: (leaseId) =>
          owner === current && childLive(current.child) && leaseId === current.lease.portal.leaseId,
      });
      return pipeline.start(request);
    },
  };

  /** GNOME only offers a compositor-selected size, and only one at a time. */
  const createSlotFree = (mode: VirtualDisplaySelection): boolean =>
    !closed &&
    !creating &&
    !owner &&
    pendingChildren.size === 0 &&
    "kind" in mode &&
    mode.kind === "automatic";

  /** Present pipes only: a missing bridge is not a partial portal. */
  const portalPipes = (child: PortalChild) => {
    const status = childReadable(child, 1);
    const frames = childReadable(child, 3);
    const eisStatus = childReadable(child, 5);
    const eisInput = childWritable(child, 4);
    if (!status || !frames || !eisStatus || !eisInput) throw new Error("PORTAL_BRIDGE_UNAVAILABLE");
    return { status, frames, eisStatus, eisInput };
  };

  /**
   * Consent and bridge readiness have their own bound. No media timer starts
   * until both bridges are ready; a paused frame pipe retains backpressure.
   */
  const negotiatePortalDisplay = async (
    child: PortalChild,
    pipes: { status: Readable; eisStatus: Readable },
    signal: AbortSignal,
  ): Promise<string> => {
    const [portalStatus, eisStatus] = await Promise.all([
      statusLine(pipes.status, child, 65_000, signal),
      statusLine(pipes.eisStatus, child, 65_000, signal),
    ]);
    if (
      portalStatus !== "portal-bridges-started" ||
      (eisStatus !== "EIS_READY" && eisStatus !== "EIS_READY_SCROLL") ||
      signal.aborted ||
      !childLive(child) ||
      pendingChildren.has(child)
    )
      throw new Error("PORTAL_BRIDGE_UNAVAILABLE");
    return eisStatus;
  };

  /** Binds the frame source and the input sink to one consented portal lease. */
  const buildPortalOwner = (
    child: PortalChild,
    frames: PortalFrameSource,
    eisInputPipe: Writable,
    leaseId: string,
    eisStatus: string,
    measured: { width: number; height: number },
  ): PortalOwner => {
    const built: PortalOwner = {
      lease: {
        ownedId: randomUUID(),
        screenId: `virtual-screen-${randomUUID()}`,
        portal: { leaseId, width: measured.width, height: measured.height },
      },
      child,
      frames,
      input: createPortalInputSink({
        leaseId,
        pipe: eisInputPipe,
        isReady: () => owner === built && childLive(child),
        scrollReady: eisStatus === "EIS_READY_SCROLL",
      }),
    };
    return built;
  };

  /** Logs the host-side failure class only; portal detail never reaches the log. */
  const createFailureReason = (child: PortalChild | null): string =>
    child ? (diagnostics.get(child) ?? "negotiation-failed") : "helper-start-failed";

  const unsupportedProbeCandidate = (): boolean =>
    closed ||
    (options.currentDesktop ?? process.env.XDG_CURRENT_DESKTOP ?? "")
      .toLowerCase()
      .split(":")
      .every((part) => part !== "gnome" && part !== "kde") ||
    (options.sessionType ?? process.env.XDG_SESSION_TYPE) !== "wayland";

  const probeStatusOutcome = (
    line: string,
    child: PortalChild,
    cancellation: AbortController,
  ): PortalProbeOutcome =>
    line === "portal-prerequisites-present" &&
    !closed &&
    !cancellation.signal.aborted &&
    !failedChildren.has(child) &&
    child.signalCode === null &&
    (!exitedChildren.has(child) || child.exitCode === 0)
      ? { supported: true, modes: [], automaticMode: true }
      : { supported: false, reason: "helper-failed" };

  /** Called only after the caller confirms retirement, before its answer. */
  const retiredProbeUnavailable = (child: PortalChild): boolean =>
    closed || child.signalCode !== null || failedChildren.has(child);

  return {
    portalPipeline,
    async probe() {
      if (unsupportedProbeCandidate()) return { supported: false, reason: "unsupported-platform" };
      // An unconfirmed helper exit blocks every later Create, so readiness would lie.
      if (pendingChildren.size > 0) return { supported: false, reason: "capture-unavailable" };
      for (const path of [script, media, eis]) {
        const available = await executable(path);
        if (closed || pendingChildren.size > 0)
          return { supported: false, reason: "capture-unavailable" };
        if (!available) return { supported: false, reason: "helper-missing" };
      }
      let child: PortalChild | null = null;
      const cancellation = new AbortController();
      let outcome: PortalProbeOutcome;
      try {
        child = spawnOwner(python, script, "probe");
        probes.set(child, cancellation);
        watchChild(child);
        const piped = childReadable(child, 1);
        if (!piped) throw new Error("PORTAL_STATUS_MISSING");
        const line = await statusLine(piped, child, 5_000, cancellation.signal);
        outcome = probeStatusOutcome(line, child, cancellation);
      } catch {
        outcome = { supported: false, reason: "capture-unavailable" };
      }
      // An unretired probe child would outlive this answer, so it wins.
      cancellation.abort();
      if (!child || !(await retireChild(child)) || retiredProbeUnavailable(child))
        return { supported: false, reason: "capture-unavailable" };
      return outcome;
    },
    async create(mode: VirtualDisplaySelection) {
      if (!createSlotFree(mode)) throw new Error("PORTAL_MODE_UNAVAILABLE");
      creating = true;
      let child: PortalChild | null = null;
      let frames: PortalFrameSource | null = null;
      try {
        child = spawnOwner(python, script, "run");
        const pending = {
          child,
          frames: null as PortalFrameSource | null,
          cancellation: new AbortController(),
        };
        negotiating = pending;
        watchChild(child);
        const currentChild = child;
        const pipes = portalPipes(currentChild);
        pipes.frames.pause();
        const leaseId = randomUUID();
        const eisStatus = await negotiatePortalDisplay(
          currentChild,
          pipes,
          pending.cancellation.signal,
        );
        if (closed || negotiating !== pending || !childLive(currentChild))
          throw new Error("PORTAL_SESSION_CLOSED");
        // A frame failure before an owner exists still has to stop the child.
        const slot: { current: PortalOwner | null } = { current: null };
        frames = new PortalFrameSource(pipes.frames, leaseId, () => {
          if (slot.current) retire(slot.current);
          else void retireChild(currentChild);
        });
        pending.frames = frames;
        pipes.frames.resume();
        await frames.waitForFirstFrame();
        const measured = frames.currentDimensions();
        if (
          closed ||
          negotiating !== pending ||
          !childLive(currentChild) ||
          pendingChildren.has(currentChild) ||
          !measured
        )
          throw new Error("PORTAL_SESSION_CLOSED");
        const built = buildPortalOwner(
          currentChild,
          frames,
          pipes.eisInput,
          leaseId,
          eisStatus,
          measured,
        );
        slot.current = built;
        owner = built;
        return built.lease;
      } catch {
        if (negotiating?.child === child) negotiating.cancellation.abort();
        frames?.close();
        if (child) await retireChild(child);
        log.warn("[stream-relay] Linux portal create failed", {
          reason: createFailureReason(child),
        });
        throw new Error("PORTAL_CREATE_FAILED");
      } finally {
        if (negotiating?.child === child) negotiating = null;
        creating = false;
      }
    },
    async destroy(ownedId) {
      const current = owner;
      if (!current || current.lease.ownedId !== ownedId) return false;
      owner = null;
      current.frames.close();
      current.input.close?.();
      const stopped = await retireChild(current.child);
      if (!stopped) options.onUnavailable?.(current.lease.ownedId);
      return stopped;
    },
    current: () => owner?.lease ?? null,
    excludedOsScreenIds: () => [],
    observeOsScreens: () => undefined,
    async close() {
      closed = true;
      const pending = negotiating;
      negotiating = null;
      pending?.cancellation.abort();
      pending?.frames?.close();
      for (const cancellation of probes.values()) cancellation.abort();
      const current = owner;
      owner = null;
      if (current) {
        current.frames.close();
        current.input.close?.();
      }
      const children = new Set([...probes.keys(), ...pendingChildren]);
      if (current) children.add(current.child);
      if (pending) children.add(pending.child);
      await Promise.all([...children].map(retireChild));
    },
  };
}
