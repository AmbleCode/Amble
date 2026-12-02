import {
  type StreamDenialCode,
  type StreamEngine,
  type StreamEngineClient,
  type StreamEngineHost,
  type StreamGrant,
  type StreamHostCapabilities,
  type StreamInputEvent,
  type StreamInputOutcome,
  type StreamOpenOptions,
  type StreamOpenOutcome,
  type StreamSessionDescriptor,
  type StreamSignal,
  type StreamSource,
} from "./remote-desktop.js";

interface HostSession extends StreamSessionDescriptor {
  deviceId: string;
  revoked: boolean;
  inputsAccepted: number;
  signalsReceived: number;
}

export interface MockStreamEngineOptions {
  sources?: StreamSource[];
  capabilities?: StreamHostCapabilities;
}

/**
 * In-memory Phase A engine. Policy, in order:
 * 1. unpaired device -> STREAM_PAIRING_REQUIRED
 * 2. revoked device/session -> STREAM_REVOKED
 * 3. unknown source -> STREAM_SIBLING_DENIED (no sibling or arbitrary ID opens)
 * 4. unsupported encoder -> STREAM_ENCODER_UNSUPPORTED
 * 5. view-grant input -> STREAM_INPUT_DENIED (host-side enforcement)
 */
export class MockStreamEngineHost implements StreamEngineHost {
  private readonly sources: StreamSource[];
  private readonly capabilities: StreamHostCapabilities;
  private sessions = new Map<string, HostSession>();
  private revokedDevices = new Set<string>();
  private nextSession = 1;

  constructor(options: MockStreamEngineOptions = {}) {
    this.sources =
      options.sources ??
      ([
        { sourceId: "unity-my-game", kind: "unity-project", title: "My Game" },
        { sourceId: "file-notes-doc", kind: "file", title: "Notes" },
      ] as StreamSource[]);
    this.capabilities = options.capabilities ?? {
      encoders: ["nvenc", "software"],
      softwareFallback: true,
    };
  }

  listSources(): StreamSource[] {
    return this.sources.map((source) => ({ ...source }));
  }

  getCapabilities(): StreamHostCapabilities {
    return {
      ...this.capabilities,
      encoders: [...this.capabilities.encoders],
    };
  }

  openSession(options: StreamOpenOptions): StreamOpenOutcome {
    if (!options.paired || this.revokedDevices.has(options.deviceId)) {
      if (this.revokedDevices.has(options.deviceId)) {
        return denied("STREAM_REVOKED");
      }
      return denied("STREAM_PAIRING_REQUIRED");
    }
    const source = this.sources.find((entry) => entry.sourceId === options.sourceId);
    if (!source) return denied("STREAM_SIBLING_DENIED");
    let encoder = options.requestedEncoder ?? this.capabilities.encoders[0];
    if (!this.capabilities.encoders.includes(encoder)) {
      return denied("STREAM_ENCODER_UNSUPPORTED");
    }
    const softwareFallback =
      encoder === "software" && this.capabilities.encoders[0] !== "software" ? true : undefined;
    const session: HostSession = {
      sessionId: `stream-${this.nextSession++}`,
      sourceId: source.sourceId,
      grant: options.grant,
      encoder,
      ...(softwareFallback !== undefined ? { softwareFallback } : {}),
      transport: `opaque-token-${this.nextSession}`,
      deviceId: options.deviceId,
      revoked: false,
      inputsAccepted: 0,
      signalsReceived: 0,
    };
    this.sessions.set(session.sessionId, session);
    return { status: "opened", session: publicSession(session, this.capabilities) };
  }

  closeSession(sessionId: string): void {
    this.sessions.delete(sessionId);
  }

  revokeDevice(deviceId: string): void {
    this.revokedDevices.add(deviceId);
    for (const [id, session] of this.sessions) {
      if (session.deviceId === deviceId) this.sessions.delete(id);
    }
  }

  revokeSession(sessionId: string): void {
    this.sessions.delete(sessionId);
  }

  getSession(sessionId: string): StreamSessionDescriptor | null {
    const session = this.sessions.get(sessionId);
    return session ? publicSession(session, this.capabilities) : null;
  }

  sessionOwner(sessionId: string): string | null {
    return this.sessions.get(sessionId)?.deviceId ?? null;
  }

  sendInput(sessionId: string, event: StreamInputEvent): StreamInputOutcome {
    const session = this.sessions.get(sessionId);
    if (!session || session.revoked) return denied("STREAM_REVOKED");
    if (this.revokedDevices.has(session.deviceId)) return denied("STREAM_REVOKED");
    void event;
    if (session.grant !== "control") return denied("STREAM_INPUT_DENIED");
    session.inputsAccepted += 1;
    return { status: "accepted" };
  }

  /** Test hook: how many inputs the host accepted for a session. */
  inputsAcceptedFor(sessionId: string): number {
    return this.sessions.get(sessionId)?.inputsAccepted ?? 0;
  }

  /** Test hook: how many signals the mock host received for a session. */
  signalsFor(sessionId: string): number {
    return this.sessions.get(sessionId)?.signalsReceived ?? 0;
  }

  signalSession(sessionId: string, signal: StreamSignal): boolean {
    const session = this.sessions.get(sessionId);
    if (!session || session.revoked) return false;
    if (this.revokedDevices.has(session.deviceId)) return false;
    void signal;
    session.signalsReceived += 1;
    return true;
  }
}

class MockStreamEngineClient implements StreamEngineClient {
  private session: StreamSessionDescriptor | null = null;
  private frames = 0;

  constructor(
    private readonly host: MockStreamEngineHost,
    private readonly deviceId: string,
    private readonly paired: boolean,
  ) {
    void this.deviceId;
    void this.paired;
  }

  attach(session: StreamSessionDescriptor): void {
    this.session = { ...session };
    // Mock frames prove the launcher -> token -> frames leg without media.
    this.frames += 1;
  }

  detach(): void {
    this.session = null;
  }

  currentSession(): StreamSessionDescriptor | null {
    return this.session ? { ...this.session } : null;
  }

  sendInput(event: StreamInputEvent): StreamInputOutcome {
    if (!this.session) return { status: "denied", code: "STREAM_REVOKED" };
    const outcome = this.host.sendInput(this.session.sessionId, event);
    if (outcome.status === "accepted") this.frames += 1;
    return outcome;
  }

  framesReceived(): number {
    return this.frames;
  }
}

export function createMockStreamEngine(options: MockStreamEngineOptions = {}): StreamEngine {
  const host = new MockStreamEngineHost(options);
  return {
    host,
    createClient: (deviceId: string, paired: boolean) =>
      new MockStreamEngineClient(host, deviceId, paired),
  };
}

function publicSession(
  session: HostSession,
  capabilities?: StreamHostCapabilities,
): StreamSessionDescriptor {
  return {
    sessionId: session.sessionId,
    sourceId: session.sourceId,
    grant: session.grant as StreamGrant,
    encoder: session.encoder,
    ...(session.softwareFallback !== undefined
      ? { softwareFallback: session.softwareFallback }
      : {}),
    ...(session.transport !== undefined ? { transport: session.transport } : {}),
    ...(capabilities?.pointerSpace !== undefined
      ? { pointerSpace: capabilities.pointerSpace }
      : {}),
  };
}

function denied(code: StreamDenialCode): StreamOpenOutcome & StreamInputOutcome {
  return { status: "denied", code };
}
