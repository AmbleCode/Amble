import type { AttestedViewingRoute } from "../../remote-routes/remote-access-time/index.js";
import type { NativePreviewBinding } from "@getpaseo/protocol/native-preview";
import { randomBytes, timingSafeEqual } from "node:crypto";
import {
  isPreviewRtcSignalAllowed,
  type PreviewRtcEngineDaemonMessage,
  type PreviewRtcSignal,
  type PreviewRtcTarget,
} from "@getpaseo/protocol/preview-rtc";

import type { StreamIceServer } from "@getpaseo/protocol/remote-desktop";
import { provisionPreviewRelayIce } from "./relay-ice.js";

interface Denial {
  status: "denied";
  code: "PREVIEW_ACCESS_DENIED" | "PREVIEW_ACCESS_UNAVAILABLE";
}
export type PreviewRtcOpenResult =
  | { status: "opened"; sessionId: string; transport?: "relay"; iceServers?: StreamIceServer[] }
  | Denial;

// The browser gives RTC 15 seconds to connect. Allow the hidden Electron peer
// to load under host startup pressure while leaving time for signaling.
const ENGINE_OPEN_DEADLINE_MS = 12_000;

interface Engine {
  send(message: PreviewRtcEngineDaemonMessage): void;
}
interface Session {
  attestedRoute: AttestedViewingRoute;
  transport?: "relay";
  principalId: string;
  ownerSource: object;
  target: Readonly<PreviewRtcTarget>;
  nativeBinding?: Readonly<NativePreviewBinding>;
  secret: string;
  authorized(): Promise<boolean>;
  deliver(signal: PreviewRtcSignal): void;
  ended(): void;
  closeChannels: Set<() => void>;
  settle(ready: boolean): void;
  deadline: ReturnType<typeof setTimeout>;
  guard: ReturnType<typeof setInterval>;
  ready: boolean;
}

/**
 * Signaling and local-IPC binding only. PrivatePreviewHost owns every app
 * lease, service connection, runtime pin and its revocation signal.
 */
export class PreviewRtcSessions {
  private engine: Engine | null = null;
  private readonly sessions = new Map<string, Session>();
  private closed = false;

  constructor(
    private readonly hostIdentity: { serverId: string; daemonPublicKeyB64: string },
    private readonly onEngineChanged?: () => void,
  ) {}

  hasEngine(): boolean {
    return !this.closed && this.engine !== null;
  }

  registerEngine(engine: Engine): () => void {
    if (this.closed) return () => {};
    this.retireEngine();
    this.engine = engine;
    this.onEngineChanged?.();
    return () => {
      if (this.engine === engine) this.retireEngine();
    };
  }

  private engineForOpen(): Engine | null {
    if (this.closed || !this.engine || this.sessions.size >= 16) return null;
    return this.engine;
  }

  async open(input: {
    principalId: string;
    ownerSource: object;
    attestedRoute?: AttestedViewingRoute;
    target: PreviewRtcTarget;
    nativeBinding?: NativePreviewBinding;
    authorized(): Promise<boolean>;
    deliver(signal: PreviewRtcSignal): void;
    ended(): void;
    transport?: "relay";
    relayAllowed?(): boolean;
    getTurnServers?(): Promise<unknown>;
  }): Promise<PreviewRtcOpenResult> {
    if (
      input.nativeBinding &&
      (input.nativeBinding.workspaceId !== input.target.workspaceId ||
        input.target.scriptName !== `native-${input.nativeBinding.targetId}`)
    )
      return { status: "denied", code: "PREVIEW_ACCESS_DENIED" };
    if (!this.engineForOpen()) return { status: "denied", code: "PREVIEW_ACCESS_UNAVAILABLE" };
    if (!(await permitted(input.authorized)))
      return { status: "denied", code: "PREVIEW_ACCESS_DENIED" };
    let iceServers: StreamIceServer[] | undefined;
    const authorized = async () =>
      (!input.transport || input.relayAllowed?.() === true) && (await input.authorized());
    if (input.transport) {
      const provisioned = await provisionPreviewRelayIce({
        authorized,
        relayAllowed: input.relayAllowed ?? (() => false),
        getTurnServers: input.getTurnServers ?? (async () => []),
      });
      if (provisioned.status !== "ready") return provisioned;
      iceServers = provisioned.iceServers;
    }
    // Authorization may yield while other opens reserve sessions. Recheck and
    // insert without another await so the 16-session bound is atomic.
    const engine = this.engineForOpen();
    if (!engine) return { status: "denied", code: "PREVIEW_ACCESS_UNAVAILABLE" };
    const sessionId = randomBytes(24).toString("base64url");
    const secret = randomBytes(32).toString("base64url");
    const target = Object.freeze({ ...input.target });
    let settle!: (ready: boolean) => void;
    const opened = new Promise<boolean>((resolve) => {
      settle = resolve;
    });
    const deadline = setTimeout(() => this.close(sessionId), ENGINE_OPEN_DEADLINE_MS);
    deadline.unref();
    let checking = false;
    const guard = setInterval(() => {
      if (checking) return;
      checking = true;
      void permitted(authorized)
        .then((allowed) => {
          if (!allowed) this.close(sessionId);
          return undefined;
        })
        .finally(() => {
          checking = false;
        });
    }, 1_000);
    guard.unref();
    this.sessions.set(sessionId, {
      transport: input.transport,
      attestedRoute: input.attestedRoute ?? "unknown",
      principalId: input.principalId,
      ownerSource: input.ownerSource,
      target,
      nativeBinding: input.nativeBinding ? Object.freeze({ ...input.nativeBinding }) : undefined,
      secret,
      authorized,
      deliver: input.deliver,
      ended: input.ended,
      closeChannels: new Set(),
      settle,
      deadline,
      guard,
      ready: false,
    });
    try {
      engine.send({
        type: "preview.rtc.engine.open.request",
        requestId: sessionId,
        sessionId,
        bindingSecret: secret,
        ...(input.transport ? { transport: input.transport, iceServers } : {}),
        target,
        ...(input.nativeBinding ? { nativeBinding: input.nativeBinding } : {}),
        hostIdentity: this.hostIdentity,
      });
    } catch {
      this.close(sessionId);
    }
    if (!(await opened) || !(await permitted(authorized)) || !this.sessions.has(sessionId)) {
      this.close(sessionId);
      return { status: "denied", code: "PREVIEW_ACCESS_UNAVAILABLE" };
    }
    return {
      status: "opened",
      sessionId,
      ...(input.transport ? { transport: input.transport, iceServers } : {}),
    };
  }

  engineOpened(sessionId: string, ready: boolean): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;
    if (!ready) {
      this.close(sessionId);
      return;
    }
    session.ready = true;
    clearTimeout(session.deadline);
    session.settle(true);
  }

  engineEnded(sessionId: string): void {
    this.close(sessionId);
  }

  async engineSignal(sessionId: string, signal: PreviewRtcSignal): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (
      !session ||
      !session.ready ||
      signal.kind === "answer" ||
      !isPreviewRtcSignalAllowed(signal, session.transport)
    ) {
      this.close(sessionId);
      return;
    }
    if (!(await permitted(session.authorized)) || this.sessions.get(sessionId) !== session) {
      this.close(sessionId);
      return;
    }
    session.deliver(signal);
  }

  async viewerSignal(
    principalId: string,
    ownerSource: object | undefined,
    sessionId: string,
    signal: PreviewRtcSignal,
  ): Promise<boolean> {
    const session = this.sessions.get(sessionId);
    if (
      !session ||
      !session.ready ||
      session.principalId !== principalId ||
      session.ownerSource !== ownerSource
    )
      return false;
    if (signal.kind === "offer" || !isPreviewRtcSignalAllowed(signal, session.transport)) {
      this.close(sessionId);
      return false;
    }
    if (!(await permitted(session.authorized)) || this.sessions.get(sessionId) !== session) {
      this.close(sessionId);
      return false;
    }
    try {
      this.engine?.send({ type: "preview.rtc.engine.signal", payload: { sessionId, signal } });
      return this.engine !== null;
    } catch {
      this.close(sessionId);
      return false;
    }
  }

  /** An OS-IPC socket proves possession of the engine-only secret. */
  async bindChannel(input: { sessionId: string; secret: string; close(): void }): Promise<{
    principalId: string;
    target: PreviewRtcTarget;
    transport?: "relay";
    attestedRoute: AttestedViewingRoute;
    release(): void;
  } | null> {
    const session = this.sessions.get(input.sessionId);
    if (
      !session?.ready ||
      session.nativeBinding !== undefined ||
      !sameSecret(session.secret, input.secret) ||
      session.closeChannels.size >= 64
    )
      return null;
    if (
      !(await permitted(session.authorized)) ||
      this.sessions.get(input.sessionId) !== session ||
      session.closeChannels.size >= 64
    )
      return null;
    session.closeChannels.add(input.close);
    return {
      transport: session.transport,
      attestedRoute: session.attestedRoute,
      principalId: session.principalId,
      target: session.target,
      release: () => session.closeChannels.delete(input.close),
    };
  }

  /** A rendered lease may attach video only to its own live, authorized RTC peer. */
  async mayBindVideo(input: {
    sessionId: string;
    principalId: string;
    target: PreviewRtcTarget;
  }): Promise<boolean> {
    const session = this.sessions.get(input.sessionId);
    if (
      !session?.ready ||
      session.nativeBinding !== undefined ||
      !this.engine ||
      session.principalId !== input.principalId ||
      session.target.workspaceId !== input.target.workspaceId ||
      session.target.scriptName !== input.target.scriptName
    )
      return false;
    return (await permitted(session.authorized)) && this.sessions.get(input.sessionId) === session;
  }

  /** Native media may bind only to its exact admitted channel and socket. */
  async mayBindNativeVideo(input: {
    sessionId: string;
    principalId: string;
    ownerSource: object;
    binding: NativePreviewBinding;
  }): Promise<boolean> {
    const session = this.sessions.get(input.sessionId);
    const binding = session?.nativeBinding;
    if (
      !session?.ready ||
      !this.engine ||
      !binding ||
      session.principalId !== input.principalId ||
      session.ownerSource !== input.ownerSource
    )
      return false;
    const fields = [
      "projectId",
      "workspaceId",
      "targetId",
      "deviceId",
      "sessionId",
      "grantId",
      "generation",
      "grant",
    ] as const;
    if (!fields.every((key) => binding[key] === input.binding[key])) return false;
    return (await permitted(session.authorized)) && this.sessions.get(input.sessionId) === session;
  }

  closeForPrincipal(principalId: string): void {
    for (const [id, session] of this.sessions)
      if (session.principalId === principalId) this.close(id);
  }

  closeForTarget(target: PreviewRtcTarget): void {
    for (const [id, session] of this.sessions)
      if (
        session.target.workspaceId === target.workspaceId &&
        session.target.scriptName === target.scriptName
      )
        this.close(id);
  }

  closeForViewer(principalId: string, ownerSource: object | undefined, sessionId: string): boolean {
    const session = this.sessions.get(sessionId);
    if (!session || session.principalId !== principalId || session.ownerSource !== ownerSource)
      return false;
    this.close(sessionId);
    return true;
  }

  close(sessionId: string): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;
    this.sessions.delete(sessionId);
    clearTimeout(session.deadline);
    clearInterval(session.guard);
    session.settle(false);
    session.ended();
    for (const close of session.closeChannels) close();
    session.closeChannels.clear();
    try {
      this.engine?.send({ type: "preview.rtc.engine.stop", payload: { sessionId } });
    } catch {
      // The engine connection can already be gone; local channels are closed.
    }
  }

  closeAll(): void {
    this.closed = true;
    this.retireEngine();
  }

  retireSessions(): void {
    for (const id of this.sessions.keys()) this.close(id);
  }

  private retireEngine(): void {
    this.retireSessions();
    const hadEngine = this.engine !== null;
    this.engine = null;
    if (hadEngine) this.onEngineChanged?.();
  }
}

function sameSecret(expected: string, actual: string): boolean {
  const left = Buffer.from(expected);
  const right = Buffer.from(actual);
  return left.length === right.length && timingSafeEqual(left, right);
}

async function permitted(authorized: () => Promise<boolean>): Promise<boolean> {
  try {
    return await authorized();
  } catch {
    return false;
  }
}
