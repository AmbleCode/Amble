import type { ChildProcess } from "node:child_process";

const MAX_MESSAGE_BYTES = 8 * 1024 * 1024;

export interface LspConnection {
  request(method: string, params: unknown, timeoutMs: number): Promise<unknown>;
  notify(method: string, params: unknown): void;
  onNotification(listener: (method: string, params: unknown) => void): void;
  /** Returns a function that stops listening. */
  onClose(listener: () => void): () => void;
  close(): void;
}

interface Pending {
  resolve(value: unknown): void;
  reject(error: Error): void;
  timer: ReturnType<typeof setTimeout>;
}

/** JSON-RPC with LSP's Content-Length framing over a language server's stdio. */
export function connectLanguageServer(child: ChildProcess, kill: () => void): LspConnection {
  let buffer = Buffer.alloc(0);
  let nextId = 0;
  let closed = false;
  const pending = new Map<number, Pending>();
  const listeners: Array<(method: string, params: unknown) => void> = [];
  const closeListeners = new Set<() => void>();

  function send(message: object): void {
    if (closed || !child.stdin?.writable) return;
    const body = Buffer.from(JSON.stringify({ jsonrpc: "2.0", ...message }), "utf8");
    child.stdin.write(`Content-Length: ${body.length}\r\n\r\n`);
    child.stdin.write(body);
  }

  function finish(): void {
    if (closed) return;
    closed = true;
    buffer = Buffer.alloc(0);
    for (const request of pending.values()) {
      clearTimeout(request.timer);
      request.reject(new Error("The language server stopped."));
    }
    pending.clear();
    kill();
    for (const listener of closeListeners) listener();
  }

  /** Servers ask their client for things; answer with "nothing" and never act on them. */
  function answer(id: number | string, method: string, params: unknown): void {
    if (method === "workspace/configuration") {
      const items = (params as { items?: unknown[] } | null)?.items ?? [];
      send({ id, result: items.map(() => null) });
    } else if (
      method === "client/registerCapability" ||
      method === "client/unregisterCapability" ||
      method === "window/workDoneProgress/create" ||
      method === "window/showMessageRequest" ||
      method === "workspace/workspaceFolders"
    ) {
      send({ id, result: null });
    } else {
      send({ id, error: { code: -32601, message: "Method not found" } });
    }
  }

  function receive(message: {
    id?: number | string;
    method?: string;
    params?: unknown;
    result?: unknown;
    error?: { message?: string };
  }): void {
    if (message.method !== undefined) {
      if (message.id !== undefined) answer(message.id, message.method, message.params);
      else for (const listener of listeners) listener(message.method, message.params);
      return;
    }
    const request = pending.get(message.id as number);
    if (!request) return;
    pending.delete(message.id as number);
    clearTimeout(request.timer);
    if (message.error) request.reject(new Error(message.error.message ?? "Request failed."));
    else request.resolve(message.result);
  }

  child.stdout?.on("data", (chunk: Buffer) => {
    if (closed) return;
    buffer = Buffer.concat([buffer, chunk]);
    for (;;) {
      const headerEnd = buffer.indexOf("\r\n\r\n");
      if (headerEnd < 0) {
        if (buffer.length > 8192) finish();
        return;
      }
      const length = Number(
        /content-length:\s*(\d+)/i.exec(buffer.subarray(0, headerEnd).toString("ascii"))?.[1],
      );
      if (!Number.isSafeInteger(length) || length > MAX_MESSAGE_BYTES) return finish();
      const end = headerEnd + 4 + length;
      if (buffer.length < end) return;
      const body = buffer.subarray(headerEnd + 4, end).toString("utf8");
      buffer = buffer.subarray(end);
      try {
        receive(JSON.parse(body));
      } catch {
        return finish();
      }
    }
  });
  // Unread stderr would fill its pipe and stall the server.
  child.stderr?.on("data", () => undefined);
  child.stdin?.on("error", finish);
  child.once("error", finish);
  child.once("exit", finish);

  return {
    request(method, params, timeoutMs) {
      if (closed) return Promise.reject(new Error("The language server stopped."));
      const id = ++nextId;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(id);
          send({ method: "$/cancelRequest", params: { id } });
          reject(new Error("The language server did not answer in time."));
        }, timeoutMs);
        pending.set(id, { resolve, reject, timer });
        send({ id, method, params });
      });
    },
    notify: (method, params) => send({ method, params }),
    onNotification: (listener) => void listeners.push(listener),
    onClose(listener) {
      if (closed) listener();
      else closeListeners.add(listener);
      return () => void closeListeners.delete(listener);
    },
    close: finish,
  };
}
