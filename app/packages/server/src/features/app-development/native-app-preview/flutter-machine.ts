export interface FlutterMachineEvent {
  event: string;
  params: Record<string, unknown>;
}
export class FlutterMachineRequestError extends Error {
  constructor(readonly kind: "rejected" | "timeout" | "cancelled" | "transport") {
    super(kind === "cancelled" ? "NATIVE_SESSION_STALE" : "NATIVE_PREVIEW_FAILED");
    this.name = "FlutterMachineRequestError";
  }
}
interface Pending {
  resolve(value: unknown): void;
  reject(error: Error): void;
  dispose(): void;
}
const MAX_LINE = 256 * 1024;
const MAX_PENDING = 8;

/** Flutter's public protocol is a bracketed array on each line, mixed with ordinary output. */
export function createFlutterMachine(input: {
  send(line: string): void;
  event(event: FlutterMachineEvent): void;
  output(line: string): void;
  failed(error: Error): void;
}) {
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const pending = new Map<number, Pending>();
  let nextId = 0;
  let buffer = "";
  let disposed = false;
  const dispose = () => {
    disposed = true;
    buffer = "";
    for (const request of pending.values()) {
      request.dispose();
      request.reject(new FlutterMachineRequestError("transport"));
    }
    pending.clear();
  };
  const message = (value: unknown) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return;
    const item = value as Record<string, unknown>;
    if (typeof item.id === "number") {
      const request = pending.get(item.id);
      if (!request) return;
      pending.delete(item.id);
      request.dispose();
      if (item.error !== undefined) request.reject(new FlutterMachineRequestError("rejected"));
      else request.resolve(item.result);
    } else if (
      typeof item.event === "string" &&
      item.event.length < 100 &&
      item.params &&
      typeof item.params === "object" &&
      !Array.isArray(item.params)
    ) {
      input.event({ event: item.event, params: item.params as Record<string, unknown> });
    }
  };
  const line = (value: string) => {
    if (!value.trimStart().startsWith("[")) {
      input.output(value);
      return;
    }
    let items: unknown;
    try {
      items = JSON.parse(value);
    } catch {
      input.output(value);
      return;
    }
    if (!Array.isArray(items) || items.length > 32) throw new Error("NATIVE_PREVIEW_FAILED");
    for (const item of items) message(item);
  };
  return {
    push(chunk: Uint8Array) {
      if (disposed) return;
      try {
        if (chunk.byteLength > MAX_LINE * 4) throw new Error("NATIVE_PREVIEW_FAILED");
        buffer += decoder.decode(chunk, { stream: true });
        let offset: number;
        while ((offset = buffer.indexOf("\n")) >= 0) {
          const value = buffer.slice(0, offset).replace(/\r$/u, "");
          buffer = buffer.slice(offset + 1);
          if (Buffer.byteLength(value) > MAX_LINE) throw new Error("NATIVE_PREVIEW_FAILED");
          line(value);
        }
        if (Buffer.byteLength(buffer) > MAX_LINE) throw new Error("NATIVE_PREVIEW_FAILED");
      } catch {
        dispose();
        input.failed(new Error("NATIVE_PREVIEW_FAILED"));
      }
    },
    request(
      method: "app.restart" | "app.stop" | "app.detach",
      params: Record<string, unknown>,
      signal: AbortSignal,
      timeoutMs = 30_000,
    ): Promise<unknown> {
      if (disposed || signal.aborted)
        return Promise.reject(
          new FlutterMachineRequestError(signal.aborted ? "cancelled" : "transport"),
        );
      if (pending.size >= MAX_PENDING) return Promise.reject(new Error("NATIVE_PREVIEW_BUSY"));
      if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120_000)
        return Promise.reject(new Error("NATIVE_TARGET_DENIED"));
      const id = ++nextId;
      return new Promise((resolve, reject) => {
        const abort = () => {
          const request = pending.get(id);
          if (!request) return;
          pending.delete(id);
          request.dispose();
          reject(new FlutterMachineRequestError("cancelled"));
        };
        const timer = setTimeout(() => {
          pending.delete(id);
          signal.removeEventListener("abort", abort);
          reject(new FlutterMachineRequestError("timeout"));
        }, timeoutMs);
        timer.unref?.();
        const entry = {
          resolve,
          reject,
          dispose() {
            clearTimeout(timer);
            signal.removeEventListener("abort", abort);
          },
        };
        pending.set(id, entry);
        signal.addEventListener("abort", abort, { once: true });
        try {
          input.send(`${JSON.stringify([{ id, method, params }])}\n`);
        } catch {
          pending.delete(id);
          entry.dispose();
          reject(new FlutterMachineRequestError("transport"));
        }
      });
    },
    dispose,
    get pendingCount() {
      return pending.size;
    },
  };
}
