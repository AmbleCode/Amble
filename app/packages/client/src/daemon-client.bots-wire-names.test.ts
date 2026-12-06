import { afterEach, expect, test, vi } from "vitest";
import { LEGACY_BOTS_WIRE_TABLES } from "@getpaseo/protocol/bots-compat-aliases";
import { DaemonClient } from "./daemon-client.js";
import { clients, createMockTransport, parseSentFrame } from "./daemon-client.amble-fixtures.js";

// COMPAT(botsWireNames): a 0.2.3 host answers with the former feature keys and expects the former
// message names; a current host advertises `botsWireNames` and gets the current names.
const FORMER_SYNC_KEY = Object.entries(LEGACY_BOTS_WIRE_TABLES.featureKeys).find(
  ([, current]) => current === "botSync",
)![0];
const FORMER_REQUEST = Object.entries(LEGACY_BOTS_WIRE_TABLES.types).find(
  ([, current]) => current === "bot.bots.request",
)![0];

afterEach(() => {
  for (const client of clients.splice(0)) void client.close();
});

function lastSessionFrame(sent: Array<string | Uint8Array | ArrayBuffer>) {
  const frames = sent.filter(
    (data) =>
      typeof data === "string" && (JSON.parse(data) as { type?: string }).type === "session",
  );
  return parseSentFrame(frames.at(-1));
}

async function connect(features: Record<string, boolean>) {
  const mock = createMockTransport();
  const transportFactory = vi.fn(() => mock.transport);
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "bots-wire-names",
    reconnect: { enabled: false },
    // The cold validator import shares the connect deadline; a busy host can exceed the default.
    connectTimeoutMs: 120_000,
    transportFactory,
  });
  clients.push(client);
  const connected = client.connect();
  await vi.waitFor(() => expect(transportFactory).toHaveBeenCalled(), { timeout: 120_000 });
  mock.triggerOpen({ features });
  await connected;
  return { client, mock };
}

test("a 0.2.3 host is sent the former request name and its former feature keys are understood", async () => {
  const { client, mock } = await connect({ [FORMER_SYNC_KEY]: true });
  const pending = client.bots({ action: "get" }).catch(() => undefined);
  await vi.waitFor(() => expect(lastSessionFrame(mock.sent).type).toBe(FORMER_REQUEST));
  mock.triggerClose();
  await pending;
}, 180_000);

test("a host that advertises botsWireNames is sent the current request name", async () => {
  const { client, mock } = await connect({ botSync: true, botsWireNames: true });
  const pending = client.bots({ action: "get" }).catch(() => undefined);
  await vi.waitFor(() => expect(lastSessionFrame(mock.sent).type).toBe("bot.bots.request"));
  mock.triggerClose();
  await pending;
}, 180_000);
