import type { DaemonTransport, PaseoClientConfig } from "@getpaseo/client";

type Socket = ReturnType<NonNullable<PaseoClientConfig["webSocketFactory"]>>;
type Listener = (...args: unknown[]) => void;

/** Adapts the existing pinned encrypted route to the SDK's public transport seam. */
export function createAdmittedWebSocket(transport: DaemonTransport): Socket {
  let state = 0;
  const listeners = new Map<string, Set<Listener>>();
  const cleanups: Array<() => void> = [];
  const emit = (name: string, ...args: unknown[]) => {
    for (const listener of Array.from(listeners.get(name) ?? [])) listener(...args);
  };
  const release = () => {
    for (const cleanup of cleanups.splice(0)) cleanup();
  };
  const finish = (event?: unknown) => {
    if (state === 3) return;
    state = 3;
    release();
    emit("close", event);
  };
  cleanups.push(
    transport.onOpen(() => {
      if (state !== 0) return;
      state = 1;
      emit("open");
    }),
    transport.onMessage((data, binary) => {
      if (state === 1) emit("message", data, binary);
    }),
    transport.onError((event) => {
      if (state === 3) return;
      try {
        emit("error", event);
      } finally {
        finish();
        transport.close();
      }
    }),
    transport.onClose(finish),
  );
  return {
    get readyState() {
      return state;
    },
    send(data) {
      if (state !== 1) throw new Error("AMBLE_STUDIO_CONNECTION_NOT_OPEN");
      transport.send(data);
    },
    close(code, reason) {
      if (state === 3) return;
      try {
        transport.close(code, reason);
      } finally {
        finish();
      }
    },
    on(name, listener) {
      const group = listeners.get(name) ?? new Set<Listener>();
      group.add(listener);
      listeners.set(name, group);
    },
    off(name, listener) {
      listeners.get(name)?.delete(listener);
    },
  };
}
