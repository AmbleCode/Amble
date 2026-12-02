/**
 * Keeper boundary for one relayed client data connection (ADR-0100 stage 1).
 *
 * The relay transport owns one control socket on the daemon's main thread and one data
 * socket per relayed client. Stage 2 moves a data connection's raw WebSocket, E2EE record
 * layer and `ping`/`pong` responder to a worker thread so a stalled main thread cannot
 * silence a live session. This module is the seam that holds either implementation: the
 * transport opens a keeper, attaches `keeper.socket` to the WebSocket server, and tears the
 * keeper down instead of touching the socket directly.
 *
 * Every keeper, in-process or worker-backed, keeps this contract:
 *
 * - One record order per connection (ADR-0011): frames reach the consumer in arrival order,
 *   one hand-off at a time. A frame that arrives during a hand-off is queued behind it, not
 *   delivered inside it.
 * - No unbounded keeper queue: the inbound hand-off queue drains synchronously, so it holds at
 *   most the frames that arrived while a listener was running. A frame that arrives before the
 *   first consumer attaches is held for that attach, not dropped. Outbound frames are not
 *   queued by the keeper at all; they go to the transport, which keeps the existing bounds.
 * - Teardown is idempotent and immediate. After close or terminate no frame is delivered.
 *
 * The keeper owns connection ordering, not policy. Authorization, admission, revocation and
 * quotas stay with the WebSocket server that consumes these frames.
 */

/** The socket-shaped handle a keeper exposes; identical in shape to the relay transport's socket. */
export interface RelayKeeperSocketLike {
  readonly readyState: number;
  readonly bufferedAmount?: number;
  send(data: string | Uint8Array | ArrayBuffer, callback?: (error?: Error) => void): void;
  close(code?: number, reason?: string): void;
  terminate(): void;
  on(event: "message" | "close" | "error", listener: (...args: unknown[]) => void): void;
  once(event: "close" | "error", listener: (...args: unknown[]) => void): void;
}

export interface RelayKeeper {
  readonly connectionId: string;
  /** Attach this to the WebSocket server; never the underlying transport object. */
  readonly socket: RelayKeeperSocketLike;
  readonly closed: boolean;
  /** Bytes the peer has not consumed, as the transport reports them. */
  bufferedAmount(): number | undefined;
  /** Frames received but not yet handed to a consumer. Zero between deliveries. */
  pendingFrameCount(): number;
  close(code?: number, reason?: string): void;
  terminate(): void;
}

export interface OpenRelayKeeperInput {
  connectionId: string;
  socket: RelayKeeperSocketLike;
}

/**
 * The in-process keeper: today's transport, behind the seam. It adds ordering and teardown
 * bookkeeping only, so the daemon behaves exactly as it did before the seam existed.
 */
export function createInProcessRelayKeeper(input: OpenRelayKeeperInput): RelayKeeper {
  const { connectionId, socket } = input;
  const messageListeners: Array<(...args: unknown[]) => void> = [];
  const queuedFrames: unknown[][] = [];
  let delivering = false;
  let closed = false;

  const drain = (): void => {
    if (delivering || messageListeners.length === 0) return;
    delivering = true;
    try {
      while (queuedFrames.length > 0) {
        if (closed) break;
        const frame = queuedFrames.shift()!;
        for (const listener of messageListeners.slice()) {
          listener(...frame);
        }
      }
    } finally {
      delivering = false;
      if (closed) queuedFrames.length = 0;
    }
  };

  // Subscribe before the consumer attaches so a frame that arrives during attachment is
  // queued rather than lost.
  socket.on("message", (...args: unknown[]) => {
    if (closed) return;
    queuedFrames.push(args);
    drain();
  });
  socket.once("close", () => {
    closed = true;
    queuedFrames.length = 0;
  });

  const keeperSocket: RelayKeeperSocketLike = {
    get readyState() {
      return socket.readyState;
    },
    get bufferedAmount() {
      return socket.bufferedAmount;
    },
    send(data, callback) {
      socket.send(data, callback);
    },
    close(code, reason) {
      keeper.close(code, reason);
    },
    terminate() {
      keeper.terminate();
    },
    on(event, listener) {
      if (event === "message") {
        messageListeners.push(listener);
        drain();
        return;
      }
      socket.on(event, listener);
    },
    once(event, listener) {
      socket.once(event, listener);
    },
  };

  const keeper: RelayKeeper = {
    connectionId,
    socket: keeperSocket,
    get closed() {
      return closed;
    },
    bufferedAmount() {
      return typeof socket.bufferedAmount === "number" ? socket.bufferedAmount : undefined;
    },
    pendingFrameCount() {
      return queuedFrames.length;
    },
    close(code, reason) {
      if (closed) return;
      closed = true;
      queuedFrames.length = 0;
      socket.close(code, reason);
    },
    terminate() {
      if (closed) return;
      closed = true;
      queuedFrames.length = 0;
      socket.terminate();
    },
  };

  return keeper;
}
