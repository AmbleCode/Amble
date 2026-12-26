import type {
  StreamSessionOpenResult,
  StreamSignal,
  StreamWindowSizeResult,
} from "@getpaseo/protocol/remote-desktop";
import type {
  StreamEngineEndedMessage,
  StreamEngineInputLease,
  StreamEngineInputRequest,
  StreamEngineResizeRequest,
  StreamEngineInputResponse,
  StreamEngineOpenRequest,
  StreamEnginePrivacyCurtainRequest,
  StreamEngineSignalMessage,
} from "@getpaseo/protocol/stream-engine";
import type { DesktopStreamEngine } from "./engine.js";
import type { PrivacyCurtain } from "./privacy-curtain.js";
import type { EngineCommandSink } from "./engine-bridge.js";

/**
 * Runs daemon bridge commands against the local `DesktopStreamEngine`.
 *
 * The daemon mints its own session ids (`engine-N`); the local engine mints
 * `desktop-N`. This sink owns that mapping so stop/input reach the right
 * capture, and it answers the daemon with the daemon-side id. Input is only
 * forwarded when the engine accepted it; view sessions never reach the
 * pipeline.
 */

const BRIDGE_DEVICE_ID = "engine-bridge";

export class EngineCommandSinkAdapter implements EngineCommandSink {
  private readonly localSessionIds = new Map<string, string>();

  constructor(
    private readonly engine: DesktopStreamEngine,
    /** Absent on a host that cannot hide its own screen. */
    private readonly curtain?: PrivacyCurtain,
  ) {}

  /** The cover belongs to the host, not to a capture: it carries no session. */
  privacyCurtain(input: StreamEnginePrivacyCurtainRequest) {
    return this.curtain
      ? this.curtain.request(input.action)
      : Promise.resolve({
          status: "denied" as const,
          code: "STREAM_UNAVAILABLE" as const,
          reason: "unsupported" as const,
        });
  }

  open(input: StreamEngineOpenRequest): Promise<StreamSessionOpenResult> {
    const outcome = this.engine.openSession({
      deviceId: BRIDGE_DEVICE_ID,
      paired: true,
      sourceId: input.sourceId,
      grant: input.grant,
      systemAudio: input.systemAudio === true,
      allowLockedDesktop: input.allowLockedDesktop === true,
      allowSecureDesktop: input.allowSecureDesktop === true,
      ...(input.directInput === true ? { directInput: true } : {}),
      ...(input.requestedEncoder !== undefined ? { requestedEncoder: input.requestedEncoder } : {}),
      ...(input.maxWidth !== undefined ? { maxWidth: input.maxWidth } : {}),
      ...(input.maxHeight !== undefined ? { maxHeight: input.maxHeight } : {}),
      ...(input.maxBitrateKbps !== undefined ? { maxBitrateKbps: input.maxBitrateKbps } : {}),
      ...(input.maxFrameRate !== undefined ? { maxFrameRate: input.maxFrameRate } : {}),
      ...(input.videoPreference !== undefined ? { videoPreference: input.videoPreference } : {}),
      ...(input.iceServers !== undefined ? { iceServers: input.iceServers } : {}),
    });
    if (outcome.status === "denied") return Promise.resolve(outcome);
    this.localSessionIds.set(input.sessionId, outcome.session.sessionId);
    // The daemon keeps its own session id; the local one stays host-side.
    return Promise.resolve({ status: "opened", ...outcome.session, sessionId: input.sessionId });
  }

  /**
   * True only while the daemon session is a live control session on this native
   * owner connection. The elevated input relay asks this before it opens, and
   * again on every viewer frame; view sessions and ended sessions are false.
   */
  isControlSession(sessionId: string): boolean {
    const localSessionId = this.localSessionIds.get(sessionId);
    if (localSessionId === undefined) return false;
    return this.engine.getSession(localSessionId)?.grant === "control";
  }

  stop(sessionId: string): void {
    const localSessionId = this.localSessionIds.get(sessionId);
    if (localSessionId === undefined) return;
    this.localSessionIds.delete(sessionId);
    this.engine.closeSession(localSessionId);
  }

  /**
   * Maps a local capture that ended on its own (or failed to start) back to the
   * daemon session. Returns null when the daemon already stopped the session,
   * so the bridge never reports an end for a session that is gone.
   */
  sessionEnded(
    localSessionId: string,
    reason: StreamEngineEndedMessage["payload"]["reason"],
  ): { sessionId: string; reason: StreamEngineEndedMessage["payload"]["reason"] } | null {
    for (const [daemonSessionId, mapped] of this.localSessionIds) {
      if (mapped !== localSessionId) continue;
      this.localSessionIds.delete(daemonSessionId);
      return { sessionId: daemonSessionId, reason };
    }
    return null;
  }

  agentInput(
    input: import("@getpaseo/protocol/stream-engine").StreamEngineAgentInputRequest,
  ): Promise<import("@getpaseo/protocol/whole-desktop").NativeAgentInputResult> {
    return this.engine.agentInput(input);
  }

  snapshot(
    input: import("@getpaseo/protocol/stream-engine").StreamEngineSnapshotRequest,
  ): Promise<import("@getpaseo/protocol/whole-desktop").NativeSnapshotResult> {
    return this.engine.snapshot(input);
  }

  clipboard(
    input: import("@getpaseo/protocol/stream-engine").StreamEngineClipboardRequest,
  ): Promise<import("@getpaseo/protocol/whole-desktop").NativeClipboardResult> {
    const id = this.localSessionIds.get(input.sessionId);
    return id === undefined
      ? Promise.resolve({ status: "denied", code: "STREAM_REVOKED" })
      : this.engine.clipboard(id, input.operation, input.authorized, input.text, {
          ...(input.png !== undefined ? { png: input.png } : {}),
          ...(input.sync === true ? { sync: true } : {}),
          ...(input.images === true ? { images: true } : {}),
          ...(input.auto === true ? { auto: true } : {}),
        });
  }

  updateBitrate(
    input: import("@getpaseo/protocol/stream-engine").StreamEngineBitrateRequest,
  ): Promise<import("@getpaseo/protocol/remote-desktop").StreamBitrateResult> {
    const id = this.localSessionIds.get(input.sessionId);
    return id === undefined
      ? Promise.resolve({ status: "denied", code: "STREAM_REVOKED" })
      : this.engine.updateBitrate(id, input.maxBitrateKbps);
  }

  input(input: StreamEngineInputRequest): Promise<{
    status: "accepted" | "denied";
    code?: StreamEngineInputResponse["payload"]["code"];
  }> {
    const localSessionId = this.localSessionIds.get(input.sessionId);
    if (localSessionId === undefined) {
      return Promise.resolve({ status: "denied", code: "STREAM_REVOKED" });
    }
    return Promise.resolve(
      this.engine.sendInput(localSessionId, input.event, input.allowLockedDesktop === true),
    );
  }

  /** A confirmation for a session that is already gone changes nothing. */
  inputLease(input: StreamEngineInputLease): void {
    const localSessionId = this.localSessionIds.get(input.sessionId);
    if (localSessionId !== undefined) this.engine.setInputLease(localSessionId, input);
  }

  /** Routes sizing to the exact captured session; unknown fails closed. */
  resize(input: StreamEngineResizeRequest): Promise<StreamWindowSizeResult> {
    const localSessionId = this.localSessionIds.get(input.sessionId);
    if (localSessionId === undefined)
      return Promise.resolve({ status: "denied", code: "STREAM_REVOKED" });
    return this.engine.resizeSession(localSessionId, input.size);
  }

  /** Routes a viewer signal to the mapped local session; unknown fails closed. */
  signal(input: StreamEngineSignalMessage): boolean {
    const localSessionId = this.localSessionIds.get(input.payload.sessionId);
    if (localSessionId === undefined) return false;
    return this.engine.signalSession(localSessionId, input.payload.signal);
  }

  /**
   * Maps a local capture signal back to the daemon session without unmapping
   * it (signals keep flowing for the session's lifetime).
   */
  sessionSignal(
    localSessionId: string,
    signal: StreamSignal,
  ): { sessionId: string; signal: StreamSignal } | null {
    for (const [daemonSessionId, mapped] of this.localSessionIds) {
      if (mapped !== localSessionId) continue;
      return { sessionId: daemonSessionId, signal };
    }
    return null;
  }
}
