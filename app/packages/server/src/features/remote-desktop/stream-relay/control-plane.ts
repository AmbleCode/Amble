import type {
  StreamAppLaunchResult,
  StreamDenialCode,
  StreamEncoder,
  StreamEngineHost,
  StreamGrant,
  StreamInputEvent,
  StreamSessionInputResult,
  StreamSessionOpenResult,
  StreamSessionStopResult,
  StreamSignal,
  StreamSource,
  StreamResolvedAppLaunchDocument,
  StreamWindowSizeRequest,
  StreamWindowSizeResult,
} from "@getpaseo/protocol/remote-desktop";
import type { StreamGrants } from "./grants.js";

/**
 * Main-protocol door for the Phase A remote-desktop control plane (no media).
 *
 * Mirrors `PrivateStreamRelayHost` for paired developer clients that speak the
 * daemon's own WebSocket RPCs instead of the `lyre.stream.*` preview-relay
 * envelope. Both doors share one session authority: the same `StreamGrants`
 * table, the same `StreamEngineHost`, and the same denial codes. Session
 * admission already authenticated the caller, so the door trusts its
 * principal id and re-checks per-source grants before the engine sees the
 * request.
 *
 * Isolation rules enforced here:
 * - A missing principal never opens or joins a session.
 * - `stream.apps.list` reveals only sources granted to that device. Sources
 *   without a grant are absent, not denied in place.
 * - View never implies control: a control request against a view grant is
 *   `STREAM_INPUT_DENIED`, and the engine re-checks the session grant on
 *   every input event.
 * - Sessions are device-bound: another device's session id reads as a
 *   sibling denial, and a stale id reads as revoked.
 */

export interface StreamControlPlaneDependencies {
  grants: StreamGrants;
  /** Phase A mock now; the Phase B capture/encode engine later. */
  engine: StreamEngineHost;
  /**
   * Rebuilds paired-device view grants from live config and pairing state. The
   * composition root supplies it so a device paired after startup can stream
   * without waiting for a config change; a request is always evaluated against
   * the pairing set as of the request itself. Absent leaves the materialized
   * table untouched (tests, hosts with no pairing authority).
   */
  refreshGrants?: () => void;
  /** Live saved-app associations. Applied only after source grant filtering. */
  sourceProjectIds?: (sourceId: string) => readonly string[] | undefined;
  /** Limits association metadata to projects visible to this principal. */
  deviceProjectIds?: (deviceId: string) => readonly string[] | undefined;
}

export interface StreamAppsDescriptor {
  sources: StreamSource[];
  encoders: StreamEncoder[];
  softwareFallback?: boolean;
  maxFrameRate?: number;
  /** COMPAT(pointerSpace): added 2026-09-21; see capabilities. */
  pointerSpace?: "screen" | "normalized";
}

const MAX_LISTED_SOURCES = 64;

export class StreamControlPlane {
  constructor(private readonly dependencies: StreamControlPlaneDependencies) {}

  /** Granted sources plus host encoder capabilities for this device. */
  list(deviceId: string | undefined): StreamAppsDescriptor {
    this.dependencies.refreshGrants?.();
    const capabilities = this.dependencies.engine.getCapabilities();
    const descriptor: StreamAppsDescriptor = {
      sources: [],
      encoders: [...capabilities.encoders],
      ...(capabilities.softwareFallback !== undefined
        ? { softwareFallback: capabilities.softwareFallback }
        : {}),
      ...(capabilities.maxFrameRate !== undefined
        ? { maxFrameRate: capabilities.maxFrameRate }
        : {}),
      ...(capabilities.pointerSpace !== undefined
        ? { pointerSpace: capabilities.pointerSpace }
        : {}),
    };
    if (!deviceId) return descriptor;
    const visibleProjects = this.dependencies.deviceProjectIds?.(deviceId);
    const granted = new Set(this.dependencies.grants.list(deviceId).map((entry) => entry.sourceId));
    descriptor.sources = this.dependencies.engine
      .listSources()
      .filter((source) => granted.has(source.sourceId))
      .slice(0, MAX_LISTED_SOURCES)
      .map((source) => {
        const copy = copySource(source);
        const projectIds = this.dependencies.sourceProjectIds?.(source.sourceId);
        if (projectIds !== undefined)
          copy.projectIds = visibleProjects
            ? projectIds.filter((projectId) => visibleProjects.includes(projectId))
            : [...projectIds];
        const control = this.dependencies.grants.allows(deviceId, source.sourceId, "control");
        if (source.launchAvailable !== undefined)
          copy.launchAvailable = source.launchAvailable === true && control;
        if (source.documentLaunchAvailable !== undefined)
          copy.documentLaunchAvailable =
            source.documentLaunchAvailable === true &&
            source.launchAvailable === true &&
            capabilities.appDocumentLaunch === true &&
            control;
        copy.controlAvailable = source.controlAvailable === true && control;
        return copy;
      });
    return descriptor;
  }

  supportsDocumentLaunch(): boolean {
    return this.dependencies.engine.getCapabilities().appDocumentLaunch === true;
  }

  async launch(
    deviceId: string | undefined,
    sourceId: string,
    document?: StreamResolvedAppLaunchDocument,
  ): Promise<StreamAppLaunchResult> {
    this.dependencies.refreshGrants?.();
    if (!deviceId) return denied("STREAM_PAIRING_REQUIRED");
    if (!this.dependencies.grants.allows(deviceId, sourceId, "control"))
      return denied("STREAM_ACCESS_DENIED");
    const engine = this.dependencies.engine;
    if (
      !engine.launchSource ||
      !engine
        .listSources()
        .some(
          (source) =>
            source.sourceId === sourceId &&
            source.launchAvailable === true &&
            (!document ||
              (source.documentLaunchAvailable === true &&
                source.projectLaunchTarget === document.kind)),
        ) ||
      (document && !this.supportsDocumentLaunch())
    )
      return denied("STREAM_UNAVAILABLE");
    const result = document
      ? await engine.launchSource(sourceId, { ...document })
      : await engine.launchSource(sourceId);
    this.dependencies.refreshGrants?.();
    if (!this.dependencies.grants.allows(deviceId, sourceId, "control"))
      return denied("STREAM_REVOKED");
    return result;
  }

  open(input: {
    deviceId: string | undefined;
    sourceId: string;
    grant: StreamGrant;
    requestedEncoder?: StreamEncoder;
    maxWidth?: number;
    maxHeight?: number;
    maxBitrateKbps?: number;
    maxFrameRate?: number;
  }): StreamSessionOpenResult {
    this.dependencies.refreshGrants?.();
    const { deviceId } = input;
    if (!deviceId) return denied("STREAM_PAIRING_REQUIRED");
    if (!this.dependencies.grants.allows(deviceId, input.sourceId, input.grant)) {
      return denied(input.grant === "control" ? "STREAM_INPUT_DENIED" : "STREAM_SIBLING_DENIED");
    }
    if (
      input.grant === "control" &&
      this.dependencies.engine.listSources().find((source) => source.sourceId === input.sourceId)
        ?.controlAvailable === false
    )
      return denied("STREAM_INPUT_DENIED");
    const outcome = this.dependencies.engine.openSession({
      deviceId,
      principalId: deviceId,
      paired: true,
      sourceId: input.sourceId,
      grant: input.grant,
      ...(input.requestedEncoder !== undefined ? { requestedEncoder: input.requestedEncoder } : {}),
      ...(input.maxWidth !== undefined ? { maxWidth: input.maxWidth } : {}),
      ...(input.maxHeight !== undefined ? { maxHeight: input.maxHeight } : {}),
      ...(input.maxBitrateKbps !== undefined ? { maxBitrateKbps: input.maxBitrateKbps } : {}),
      ...(input.maxFrameRate !== undefined ? { maxFrameRate: input.maxFrameRate } : {}),
    });
    return outcome.status === "opened"
      ? { status: "opened", ...outcome.session }
      : { status: "denied", code: outcome.code };
  }

  stop(deviceId: string | undefined, sessionId: string): StreamSessionStopResult {
    if (!deviceId) return denied("STREAM_PAIRING_REQUIRED");
    const owner = this.dependencies.engine.sessionOwner(sessionId);
    if (owner === null) return denied("STREAM_REVOKED");
    if (owner !== deviceId) return denied("STREAM_SIBLING_DENIED");
    this.dependencies.engine.closeSession(sessionId);
    return { status: "stopped" };
  }

  input(
    deviceId: string | undefined,
    sessionId: string,
    event: StreamInputEvent,
  ): StreamSessionInputResult {
    if (!deviceId) return denied("STREAM_PAIRING_REQUIRED");
    const session = this.dependencies.engine.getSession(sessionId);
    if (!session) return denied("STREAM_REVOKED");
    if (this.dependencies.engine.sessionOwner(sessionId) !== deviceId)
      return denied("STREAM_SIBLING_DENIED");
    // Revalidate the live grant so a revoked control grant cannot keep
    // injecting through a session opened before revocation.
    if (
      session.grant === "control" &&
      !this.dependencies.grants.allows(deviceId, session.sourceId, "control")
    ) {
      return denied("STREAM_INPUT_DENIED");
    }
    return this.dependencies.engine.sendInput(sessionId, event);
  }

  async resize(
    deviceId: string | undefined,
    sessionId: string,
    size: StreamWindowSizeRequest,
  ): Promise<StreamWindowSizeResult> {
    this.dependencies.refreshGrants?.();
    if (!deviceId) return denied("STREAM_PAIRING_REQUIRED");
    const { engine, grants } = this.dependencies;
    const session = engine.getSession(sessionId);
    if (!session) return denied("STREAM_REVOKED");
    if (engine.sessionOwner(sessionId) !== deviceId) return denied("STREAM_SIBLING_DENIED");
    if (session.grant !== "control" || !grants.allows(deviceId, session.sourceId, "control"))
      return denied("STREAM_INPUT_DENIED");
    if (session.windowResize !== true || !engine.resizeSession)
      return denied("STREAM_RESIZE_UNSUPPORTED");
    const result = await engine.resizeSession(sessionId, size);
    if (!engine.getSession(sessionId) || engine.sessionOwner(sessionId) !== deviceId)
      return denied("STREAM_REVOKED");
    if (!grants.allows(deviceId, session.sourceId, "control")) return denied("STREAM_INPUT_DENIED");
    return result;
  }

  /**
   * Routes one viewer signal to the session's engine. Only the session owner
   * may signal it; the engine still fails closed for unknown sessions.
   */
  signal(deviceId: string | undefined, sessionId: string, signal: StreamSignal): boolean {
    if (!deviceId) return false;
    if (this.dependencies.engine.sessionOwner(sessionId) !== deviceId) return false;
    return this.dependencies.engine.signalSession(sessionId, signal);
  }
}

function denied(code: StreamDenialCode): { status: "denied"; code: StreamDenialCode } {
  return { status: "denied", code };
}

function copySource(source: StreamSource): StreamSource {
  const copy: StreamSource = {
    sourceId: source.sourceId,
    kind: source.kind,
    title: source.title,
  };
  if (source.detail !== undefined) copy.detail = source.detail;
  if (source.projectTool !== undefined) copy.projectTool = source.projectTool;
  if (source.projectLaunchTarget !== undefined)
    copy.projectLaunchTarget = source.projectLaunchTarget;
  if (source.projectFileExtensions !== undefined)
    copy.projectFileExtensions = [...source.projectFileExtensions];
  if (source.documentLaunchAvailable !== undefined)
    copy.documentLaunchAvailable = source.documentLaunchAvailable;
  if (source.iconPngDataUrl !== undefined) copy.iconPngDataUrl = source.iconPngDataUrl;
  if (source.available !== undefined) copy.available = source.available;
  if (source.launchAvailable !== undefined) copy.launchAvailable = source.launchAvailable;
  if (source.controlAvailable !== undefined) copy.controlAvailable = source.controlAvailable;
  if (source.windowResize !== undefined) copy.windowResize = source.windowResize;
  return copy;
}
