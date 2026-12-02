import { WebSocket } from "ws";

type EventHandler = (method: string, params: Record<string, unknown>) => void;

interface Pending {
  resolve(value: unknown): void;
  reject(error: Error): void;
  timer: NodeJS.Timeout;
}

export class CdpClosedError extends Error {}

/** A single-target DevTools connection (the target's own webSocketDebuggerUrl). */
export class CdpConnection {
  private nextId = 1;
  private readonly pending = new Map<number, Pending>();
  private readonly eventHandlers = new Set<EventHandler>();
  private readonly closeHandlers = new Set<() => void>();
  private closed = false;

  private constructor(private readonly socket: WebSocket) {
    socket.on("message", (data) => this.handleMessage(String(data)));
    socket.on("close", () => this.handleClose());
    socket.on("error", () => this.handleClose());
  }

  static connect(url: string, timeoutMs = 10_000): Promise<CdpConnection> {
    return new Promise((resolve, reject) => {
      // The DevTools server is loopback only; refuse anything else.
      const host = new URL(url).hostname;
      if (host !== "127.0.0.1" && host !== "localhost" && host !== "[::1]") {
        reject(new Error("Refusing a non-loopback DevTools endpoint."));
        return;
      }
      const socket = new WebSocket(url, { perMessageDeflate: false, handshakeTimeout: timeoutMs });
      socket.once("open", () => resolve(new CdpConnection(socket)));
      socket.once("error", (error) => reject(error));
    });
  }

  get isClosed(): boolean {
    return this.closed;
  }

  send(method: string, params: Record<string, unknown> = {}, timeoutMs = 30_000): Promise<unknown> {
    if (this.closed) return Promise.reject(new CdpClosedError("The browser connection is closed."));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`DevTools command ${method} timed out.`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.socket.send(JSON.stringify({ id, method, params }), (error) => {
        if (error) {
          clearTimeout(timer);
          this.pending.delete(id);
          reject(error);
        }
      });
    });
  }

  onEvent(handler: EventHandler): () => void {
    this.eventHandlers.add(handler);
    return () => this.eventHandlers.delete(handler);
  }

  onClose(handler: () => void): void {
    if (this.closed) handler();
    else this.closeHandlers.add(handler);
  }

  close(): void {
    this.handleClose();
    try {
      this.socket.close();
    } catch {
      // Already closed.
    }
  }

  private handleMessage(text: string) {
    let message: {
      id?: number;
      method?: string;
      params?: Record<string, unknown>;
      result?: unknown;
      error?: { message?: string };
    };
    try {
      message = JSON.parse(text);
    } catch {
      return;
    }
    if (typeof message.id === "number") {
      const pending = this.pending.get(message.id);
      if (!pending) return;
      this.pending.delete(message.id);
      clearTimeout(pending.timer);
      if (message.error) pending.reject(new Error(message.error.message ?? "DevTools error"));
      else pending.resolve(message.result ?? {});
      return;
    }
    if (typeof message.method === "string") {
      for (const handler of this.eventHandlers) handler(message.method, message.params ?? {});
    }
  }

  private handleClose() {
    if (this.closed) return;
    this.closed = true;
    for (const [id, pending] of this.pending) {
      clearTimeout(pending.timer);
      pending.reject(new CdpClosedError("The browser connection closed."));
      this.pending.delete(id);
    }
    for (const handler of this.closeHandlers) handler();
    this.closeHandlers.clear();
    this.eventHandlers.clear();
  }
}
