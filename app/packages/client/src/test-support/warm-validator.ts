import { DaemonClient, type DaemonTransport } from "../daemon-client.js";

/**
 * The outbound validator loads lazily, and a case that drives a synchronous mock socket needs it
 * cached. Qualifies the real warm path once; cold loading is covered by daemon-client.validator-load.test.ts.
 */
export async function warmOutboundValidator(): Promise<void> {
  let onOpen: () => void = () => {};
  let transportReady!: () => void;
  const ready = new Promise<void>((resolve) => {
    transportReady = resolve;
  });
  const transport: DaemonTransport = {
    send: () => {},
    close: () => {},
    onOpen: (handler) => {
      onOpen = handler;
      return () => {};
    },
    onClose: () => () => {},
    onError: () => () => {},
    onMessage: () => () => {},
  };
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "validator-warm-fixture",
    reconnect: { enabled: false },
    transportFactory: () => {
      transportReady();
      return transport;
    },
  });
  const connected = client.connect().catch(() => {});
  try {
    await ready;
    onOpen();
  } finally {
    await client.close();
    await connected;
  }
}
