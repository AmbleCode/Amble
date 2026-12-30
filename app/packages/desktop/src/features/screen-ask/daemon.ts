import { connect } from "node:net";
import { WebSocket } from "ws";
import type { ScreenAskImage, ScreenAskTarget, ScreenAskTurn } from "@getpaseo/protocol/screen-ask";
import { resolveDesktopDaemonStatus } from "../../daemon/daemon-manager.js";

export interface AskInput {
  provider: string;
  model: string;
  /** Only for a host that takes an effort. */
  thinkingOptionId?: string;
  question: string;
  text?: string;
  image?: ScreenAskImage;
  /** Only for a host that offers follow-ups. */
  history?: ScreenAskTurn[];
}

export interface AskHost {
  targets(): Promise<{ targets: ScreenAskTarget[]; followUps: boolean; effort: boolean }>;
  /** Aborting closes the connection, which cancels the request on the host. */
  ask(input: AskInput, signal: AbortSignal): Promise<string>;
}

const PIPE = /^(?:unix|pipe):\/\//u;
const LOOPBACK = /^(?:127\.0\.0\.1|localhost|\[::1\]):\d+$/u;

/** A connection to the host on this computer only: its owner endpoint, or else its local listener. */
async function connectLocal() {
  const status = await resolveDesktopDaemonStatus();
  const listen = status.status === "running" ? (status.ownerEndpoint ?? status.listen) : null;
  if (!listen) throw new Error("SCREEN_ASK_HOST_UNAVAILABLE");
  const address = listen.replace(PIPE, "");
  const socketPath =
    address.startsWith("/") || address.startsWith("\\\\.\\pipe\\") ? address : null;
  if (!socketPath && !LOOPBACK.test(address)) throw new Error("SCREEN_ASK_HOST_UNAVAILABLE");
  const { DaemonClient } = await import("@getpaseo/client/internal/daemon-client");
  const client = new DaemonClient({
    url: socketPath ? "ws://localhost/ws" : `ws://${address}/ws`,
    clientId: "amble-screen-ask",
    clientType: "cli",
    reconnect: { enabled: false },
    connectTimeoutMs: 5000,
    webSocketFactory: (url, options) => {
      const socket = new WebSocket(url, options?.protocols, {
        headers: options?.headers,
        ...(socketPath ? { createConnection: () => connect({ path: socketPath }) } : {}),
      });
      return {
        get readyState() {
          return socket.readyState;
        },
        send: (data) => socket.send(data),
        close: (code, reason) => socket.close(code, reason),
        on: (event, listener) => {
          socket.on(event, listener);
        },
        off: (event, listener) => {
          socket.off(event, listener);
        },
      };
    },
  });
  try {
    await client.connect();
    if (client.getLastServerInfoMessage()?.features?.screenAsk !== true)
      throw new Error("SCREEN_ASK_HOST_OUTDATED");
  } catch (error) {
    await client.close();
    throw error;
  }
  return client;
}

export const localAskHost: AskHost = {
  async targets() {
    const client = await connectLocal();
    try {
      const result = await client.screenAskTargets();
      if (result.error) throw new Error(result.error);
      // COMPAT(screenAskFollowUp): added 2026-12-27; remove gate after 2027-12-27.
      const followUps = client.getLastServerInfoMessage()?.features?.screenAskFollowUp === true;
      // COMPAT(screenAskEffort): added 2026-12-30; remove gate after 2027-12-30.
      const effort = client.getLastServerInfoMessage()?.features?.screenAskEffort === true;
      return { targets: result.targets, followUps, effort };
    } finally {
      await client.close();
    }
  },
  async ask(input, signal) {
    const client = await connectLocal();
    const cancel = () => void client.close();
    signal.addEventListener("abort", cancel, { once: true });
    try {
      signal.throwIfAborted();
      const result = await client.screenAsk(input);
      if (result.error || !result.answer) throw new Error(result.error ?? "SCREEN_ASK_FAILED");
      return result.answer;
    } finally {
      signal.removeEventListener("abort", cancel);
      await client.close();
    }
  },
};
