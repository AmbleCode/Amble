import { enrollTest } from "../../pairing/client-identity/testing.js";
import { PairingSnapshot, closeTestSnapshots } from "../../pairing/client-identity/testing.js";
import { once } from "node:events";
import { mkdtemp, rm as originalrm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { WebSocket, WebSocketServer } from "ws";
import { expect, test } from "vitest";
import { PrivatePreviewHost } from "./host.js";
import { PREVIEW_CREDIT_WINDOW } from "@getpaseo/protocol/client-preview";

test.each([false, true])(
  "unissued lease delivers denial before actual socket closes (credit=%s)",
  async (credit) => {
    const home = await mkdtemp(path.join(tmpdir(), "preview-denial-network-"));
    const host = new PrivatePreviewHost({
      pairings: new PairingSnapshot(home),
      serverId: "host",
      home,
      resolve: () => ({ port: 1, runtimeId: "terminal" }),
      isConfiguredService: async () => true,
      launch: async () => {
        throw new Error("must not launch");
      },
    });
    const server = new WebSocketServer({ host: "127.0.0.1", port: 0 });
    host.entitlement.update({
      tier: "premium",
      expiresAt: new Date(Date.now() + 90_000).toISOString(),
      membershipExpiresAt: new Date(Date.now() + 300_000).toISOString(),
    });
    let client: WebSocket | undefined;
    try {
      await once(server, "listening");
      const address = server.address();
      if (typeof address === "string") throw new Error("fixture");
      server.on("connection", (peer) =>
        host.attach({
          send: (data) =>
            new Promise<void>((resolve, reject) =>
              peer.send(data, (error) => {
                if (error) reject(error);
                else resolve();
              }),
            ),
          close: (code, reason) => peer.close(code, reason),
          on: (event, listener) => {
            if (event === "message")
              peer.on("message", (data, binary) => listener(binary ? data : data.toString()));
            else peer.on(event, listener);
          },
        }),
      );
      const paired = enrollTest(
        host.access,
        host.access.approve("client", { workspaceId: "workspace", scriptName: "web" }),
      );
      client = new WebSocket(`ws://127.0.0.1:${address.port}`);
      await once(client, "open");
      const events: string[] = [];
      const response = new Promise<unknown>((resolve, reject) => {
        client!.once("message", (data) => {
          events.push("denial");
          resolve(JSON.parse(data.toString()));
        });
        client!.once("close", () => {
          events.push("close");
          reject(new Error("closed before denial"));
        });
      });
      const closed = once(client, "close");
      client.send(
        JSON.stringify({
          type: "lyre.preview.connect",
          credential: paired.credential,
          token: "unissued",
          ...(credit ? { flowControl: "credit-v1", receiveWindow: PREVIEW_CREDIT_WINDOW } : {}),
        }),
      );
      expect(await response).toEqual({
        type: "lyre.preview.denied",
        code: "PREVIEW_ACCESS_DENIED",
      });
      expect((await closed)[0]).toBe(4003);
      expect(events).toEqual(["denial", "close"]);
    } finally {
      client?.terminate();
      host.close();
      for (const peer of server.clients) peer.terminate();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await rm(home, { recursive: true, force: true });
    }
  },
);

const rm: typeof originalrm = (...args) => {
  closeTestSnapshots();
  return originalrm(...args);
};
