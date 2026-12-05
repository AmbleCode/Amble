import type { ServerInfoStatusPayload } from "@getpaseo/protocol/messages";
import {
  isStudioHello,
  validateStudioHello,
  authenticateStudioHello,
  studioSendFailureCode,
} from "./authentication";
import { readStudioServerInfo } from "./server-info";
import { createAuthReflectionDetector } from "./auth-reflection";
import { assertLocalStudioTarget } from "./local-transport/index";
import {
  bridgeError,
  dataSize,
  decodeData,
  encodeData,
  envelope,
  matches,
  PendingFrames,
  validCloseCode,
  type DaemonTransport,
  type PostStudioMessage,
  type StudioTransportIdentity,
  type StudioTransportMessage,
} from "./wire";

export type SelectedStudioConnection =
  | { kind: "local"; home: string; listen: string; socketPath: string }
  | { kind: "paired"; connectionId: string; hostId: string }
  | { kind: "password"; connectionId: string };
export interface StudioBridgeDependencies {
  /** Node-only observation of validated metadata on this authenticated selected stream. */
  onServerInfo?: (info: ServerInfoStatusPayload) => void;
  identity: StudioTransportIdentity;
  selected: SelectedStudioConnection;
  /** Must return the current VS Code workspace trust; opening the panel grants nothing. */
  isTrusted: () => boolean;
  /** Inject the existing authenticated paired owner or the exact local IPC factory. */
  createTransport: (selected: Readonly<SelectedStudioConnection>) => DaemonTransport;
  /** Invoked only after explicit connect and a validated hello, never during activation. */
  readLocalProof: (
    selected: Readonly<Extract<SelectedStudioConnection, { kind: "local" }>>,
  ) => string | undefined | Promise<string | undefined>;
  /** Explicit password connection only; value stays in the extension, including hello auth. */
  readPassword?: (
    selected: Readonly<Extract<SelectedStudioConnection, { kind: "password" }>>,
  ) => string | undefined | Promise<string | undefined>;
  postMessage: PostStudioMessage;
}
export interface StudioTransportBridge {
  receive(message: unknown): boolean;
  dispose(): void;
  getServerInfo(): ServerInfoStatusPayload | null;
  isConnected(): boolean;
}

function validateSelection(selected: SelectedStudioConnection): void {
  if (selected.kind === "paired") {
    if (!selected.connectionId || !selected.hostId)
      throw bridgeError("AMBLE_STUDIO_INVALID_TARGET");
    return;
  }
  if (selected.kind === "password") {
    if (!selected.connectionId) throw bridgeError("AMBLE_STUDIO_INVALID_TARGET");
    return;
  }
  assertLocalStudioTarget(selected);
}

/** One panel/selection epoch owns bounded channels for its client and ephemeral probes. */
export function createStudioTransportBridge(deps: StudioBridgeDependencies): StudioTransportBridge {
  validateSelection(deps.selected);
  const identity = Object.freeze({ ...deps.identity });
  const selected = Object.freeze({ ...deps.selected });
  const sockets = new Map<number, StudioTransportBridge>();
  let highest = 0;
  let disposed = false;
  const deliverToStudio = deps.postMessage.bind(deps);
  return {
    getServerInfo() {
      let latest: ServerInfoStatusPayload | null = null;
      for (const child of sockets.values()) latest = child.getServerInfo() ?? latest;
      return latest;
    },
    isConnected() {
      return [...sockets.values()].some((child) => child.isConnected());
    },
    receive(message): boolean {
      if (disposed || !matches(message, identity)) return false;
      if (message.kind === "open") {
        if (message.socketId <= highest) return false;
        highest = message.socketId;
        if (sockets.size >= 4) {
          try {
            Promise.resolve(
              deliverToStudio({
                ...envelope(identity, message.socketId),
                kind: "closed",
                code: 1008,
                reason: "AMBLE_STUDIO_CHANNEL_LIMIT",
              }),
            ).catch(() => {});
          } catch {
            /* Disconnected panel. */
          }
          return true;
        }
        const child = createSingleChannelBridge({
          ...deps,
          identity,
          selected,
          postMessage: (m) => {
            try {
              return deliverToStudio(m);
            } finally {
              if (m.kind === "closed") {
                sockets.delete(m.socketId);
                queueMicrotask(() => child.dispose());
              }
            }
          },
        });
        sockets.set(message.socketId, child);
      }
      return sockets.get(message.socketId)?.receive(message) ?? false;
    },
    dispose(): void {
      disposed = true;
      for (const socket of sockets.values()) socket.dispose();
      sockets.clear();
    },
  };
}

function createSingleChannelBridge(deps: StudioBridgeDependencies): StudioTransportBridge {
  const identity = Object.freeze({ ...deps.identity });
  const selected = Object.freeze({ ...deps.selected });
  validateSelection(selected);
  let disposed = false;
  let reflectsAuth: ReturnType<typeof createAuthReflectionDetector> | undefined;
  let serverInfo: ServerInfoStatusPayload | null = null;
  let highestSocketId = 0;
  let current:
    | {
        id: number;
        transport: DaemonTransport;
        cleanups: Array<() => void>;
        pending: PendingFrames;
        open: boolean;
        hello: "waiting" | "pending" | "sent";
        inbound: number;
        outbound: number;
      }
    | undefined;

  const deliverToStudio = deps.postMessage.bind(deps);
  const post = (message: StudioTransportMessage): void => {
    if (disposed) return;
    try {
      Promise.resolve(deliverToStudio(message)).then(
        (accepted) => {
          if (accepted === false && current?.id === message.socketId)
            fail("AMBLE_STUDIO_DELIVERY_FAILED");
          return undefined;
        },
        () => {
          if (current?.id === message.socketId) fail("AMBLE_STUDIO_DELIVERY_FAILED");
        },
      );
    } catch {
      if (current?.id === message.socketId) fail("AMBLE_STUDIO_DELIVERY_FAILED");
    }
  };
  const retire = (code = 1000): void => {
    const previous = current;
    current = undefined;
    reflectsAuth = undefined;
    serverInfo = null;
    if (!previous) return;
    previous.pending.dispose();
    for (const cleanup of previous.cleanups) cleanup();
    try {
      previous.transport.close(code, "Studio channel closed");
    } catch {
      /* Already closed. */
    }
  };
  const fail = (code: string): void => {
    if (!current) return;
    const id = current.id;
    retire();
    post({ ...envelope(identity, id), kind: "error", code });
    post({
      ...envelope(identity, id),
      kind: "closed",
      code: code === "E2EE_UPDATE_REQUIRED" ? 4004 : 1008,
      reason: code,
    });
  };
  const send = async (m: Record<string, unknown>): Promise<void> => {
    const active = current;
    if (
      !active ||
      !active.open ||
      m.sequence !== active.inbound + 1 ||
      typeof m.isBinary !== "boolean"
    ) {
      fail("AMBLE_STUDIO_INVALID_FRAME");
      return;
    }
    active.inbound++;
    try {
      let data = decodeData(m.data);
      if (!deps.isTrusted()) throw bridgeError("AMBLE_STUDIO_WORKSPACE_UNTRUSTED");
      if (active.hello === "pending") throw bridgeError("AMBLE_STUDIO_HELLO_PENDING");
      const isHello = isStudioHello(data, m.isBinary, active.hello === "waiting");
      if (active.hello === "waiting") {
        if (!isHello) throw bridgeError("AMBLE_STUDIO_HELLO_REQUIRED");
        const hello = validateStudioHello(data);
        active.hello = "pending";
        if (selected.kind !== "paired") {
          const authenticated = await authenticateStudioHello({
            hello,
            deps,
            selected,
            isCurrent: () => current === active && !disposed,
            installSecret: (secret) => {
              reflectsAuth = createAuthReflectionDetector(secret);
            },
          });
          if (authenticated === undefined) return;
          data = authenticated;
        }
        active.hello = "sent";
      } else if (isHello) throw bridgeError("AMBLE_STUDIO_HELLO_REPLAY");
      if (current !== active || disposed) return;
      active.transport.send(data);
      post({ ...envelope(identity, active.id), kind: "ack", sequence: m.sequence as number });
    } catch (error) {
      const code = studioSendFailureCode(error);
      if (current === active) fail(code);
    }
  };

  type ActiveChannel = NonNullable<typeof current>;
  function observeServerInfo(
    active: ActiveChannel,
    data: string | Uint8Array | ArrayBuffer,
    isBinary: boolean,
  ) {
    if (active.hello !== "sent" || typeof data !== "string" || isBinary) return;
    const info = readStudioServerInfo(data);
    if (!info) return;
    serverInfo = info;
    try {
      deps.onServerInfo?.(info);
    } catch {
      /* Observation errors do not alter raw transport delivery. */
    }
  }
  function receiveServerFrame(active: ActiveChannel, data: unknown, isBinary: boolean) {
    if (current !== active || disposed) return;
    if (!deps.isTrusted()) {
      fail("AMBLE_STUDIO_WORKSPACE_UNTRUSTED");
      return;
    }
    try {
      if (!(typeof data === "string" || data instanceof Uint8Array || data instanceof ArrayBuffer))
        throw bridgeError("AMBLE_STUDIO_INVALID_FRAME");
      if (reflectsAuth?.(data)) {
        fail("AMBLE_STUDIO_AUTH_REFLECTION_DENIED");
        return;
      }
      observeServerInfo(active, data, isBinary);
      const encoded = encodeData(data);
      const sequence = ++active.outbound;
      active.pending.add(sequence, dataSize(encoded));
      post({
        ...envelope(identity, active.id),
        kind: "message",
        sequence,
        data: encoded,
        isBinary,
      });
    } catch {
      fail("AMBLE_STUDIO_BACKPRESSURE");
    }
  }

  return {
    getServerInfo: () => serverInfo,
    isConnected: () => !!current && serverInfo !== null,
    receive(message): boolean {
      if (disposed || !matches(message, identity)) return false;
      if (message.kind === "open") {
        if (message.socketId <= highestSocketId) return false;
        highestSocketId = message.socketId;
        retire();
        // No selectors or authentication are accepted from the untrusted message.
        if (
          Object.keys(message).some(
            (key) =>
              ![
                "channel",
                "version",
                "sessionId",
                "channelId",
                "generation",
                "socketId",
                "kind",
              ].includes(key),
          ) ||
          !deps.isTrusted()
        ) {
          post({
            ...envelope(identity, message.socketId),
            kind: "closed",
            code: 1008,
            reason: "AMBLE_STUDIO_OPEN_DENIED",
          });
          return true;
        }
        try {
          const transport = deps.createTransport(selected);
          const active: NonNullable<typeof current> = {
            id: message.socketId,
            transport,
            cleanups: [],
            pending: new PendingFrames(() => {
              if (current === active) fail("AMBLE_STUDIO_ACK_TIMEOUT");
            }),
            open: false,
            hello: "waiting",
            inbound: 0,
            outbound: 0,
          };
          current = active;
          active.cleanups.push(
            transport.onOpen(() => {
              if (current !== active || disposed) return;
              active.open = true;
              post({ ...envelope(identity, active.id), kind: "opened" });
            }),
            transport.onMessage((data, isBinary) => receiveServerFrame(active, data, isBinary)),
            transport.onError((event) => {
              if (current === active)
                fail(
                  event instanceof Error && event.message === "E2EE_UPDATE_REQUIRED"
                    ? "E2EE_UPDATE_REQUIRED"
                    : "AMBLE_STUDIO_TRANSPORT_ERROR",
                );
            }),
            transport.onClose((event) => {
              if (current !== active || disposed) return;
              const details =
                event && typeof event === "object" ? (event as Record<string, unknown>) : {};
              const code = typeof details.code === "number" ? details.code : 1006;
              // Only fixed legacy auth reasons may cross; arbitrary socket errors can contain secrets.
              const reason =
                details.reason === "Password required" ||
                details.reason === "Incorrect password" ||
                details.reason === "E2EE_UPDATE_REQUIRED"
                  ? details.reason
                  : "AMBLE_STUDIO_TRANSPORT_CLOSED";
              retire();
              post({ ...envelope(identity, active.id), kind: "closed", code, reason });
            }),
          );
        } catch {
          retire();
          post({
            ...envelope(identity, message.socketId),
            kind: "closed",
            code: 1006,
            reason: "AMBLE_STUDIO_CONNECT_FAILED",
          });
        }
        return true;
      }
      if (current?.id !== message.socketId) return false;
      if (message.kind === "send") void send(message);
      else if (message.kind === "ack") {
        if (!current.pending.ack(message.sequence)) fail("AMBLE_STUDIO_INVALID_ACK");
      } else if (message.kind === "close" && validCloseCode(message.code)) {
        const id = current.id;
        retire(message.code);
        post({
          ...envelope(identity, id),
          kind: "closed",
          code: message.code ?? 1000,
          reason: "AMBLE_STUDIO_CLIENT_CLOSED",
        });
      } else fail("AMBLE_STUDIO_INVALID_MESSAGE");
      return true;
    },
    dispose(): void {
      retire();
      disposed = true;
    },
  };
}
