import type { DaemonTransport, DaemonTransportFactory } from "@getpaseo/client";
import type { StudioBoot } from "./browser-boot";
import { createStudioRuntime, type StudioRuntimePorts } from "./runtime";
import {
  STUDIO_CHANNEL,
  STUDIO_VERSION,
  parseStudioHostMessage,
  type StudioBootTransportIdentity,
} from "./protocol";

export interface StudioClientConnection {
  identity: StudioBootTransportIdentity;
  url: string;
  transportFactory: DaemonTransportFactory;
}
export interface StudioAppAdapterPorts extends Omit<
  StudioRuntimePorts,
  "sessionId" | "postMessage" | "subscribeMessage" | "disposeResources"
> {
  /** Existing HostRuntime owner installs/removes selected host and its deps. */
  connectionChanged(connection: StudioClientConnection | null): void;
  disposeResources(): void;
}

/** Entry adapter consumed by parent root composition, not a parallel client runtime. */
export function createStudioAppAdapter(boot: StudioBoot, ports: StudioAppAdapterPorts) {
  let connection: StudioClientConnection | null = null;
  let generation = -1;
  let disposed = false;
  const active = new Set<DaemonTransport>();
  const retire = () => {
    connection = null;
    const retiring = [...active];
    active.clear();
    for (const transport of retiring) transport.close(1000, "");
  };
  const select = (identity: StudioBootTransportIdentity | null) => {
    if (disposed || (identity && identity.generation <= generation)) return;
    retire();
    if (!identity) {
      ports.connectionChanged(null);
      return;
    }
    generation = identity.generation;
    const selected = boot.createTransport(identity);
    const transportFactory: DaemonTransportFactory = (options) => {
      if (disposed || connection?.identity !== identity)
        throw Object.assign(new Error("Studio connection changed."), {
          code: "AMBLE_STUDIO_CONNECTION_STALE",
        });
      const transport = selected.transportFactory(options);
      active.add(transport);
      transport.onClose(() => {
        active.delete(transport);
      });
      return transport;
    };
    connection = { identity, url: selected.url, transportFactory };
    ports.connectionChanged(connection);
  };
  const unsubscribeConnection = boot.subscribe((raw) => {
    const message = parseStudioHostMessage(raw, boot.initial.sessionId);
    if (message?.kind === "connection") select(message.transport);
  });
  if (boot.initial.transport) select(boot.initial.transport);
  const runtime = createStudioRuntime({
    ...ports,
    sessionId: boot.initial.sessionId,
    postMessage: (message) => boot.api.postMessage(message), // oxlint-disable-line unicorn/require-post-message-target-origin -- Injected VS Code webview API; not Window.postMessage.
    subscribeMessage: boot.subscribe,
    disposeResources() {
      if (disposed) return;
      disposed = true;
      unsubscribeConnection();
      retire();
      ports.connectionChanged(null);
      try {
        ports.disposeResources();
      } finally {
        boot.dispose();
      }
    },
  });
  return {
    runtime,
    getConnection: () => connection,
    requestConnection() {
      if (disposed) return;
      boot.api.postMessage({
        channel: STUDIO_CHANNEL,
        version: STUDIO_VERSION,
        sessionId: boot.initial.sessionId,
        kind: "connect",
      }); // oxlint-disable-line unicorn/require-post-message-target-origin -- Injected VS Code webview API; not Window.postMessage.
    },
    dispose: runtime.dispose,
  };
}
