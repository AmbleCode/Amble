import { EventEmitter } from "node:events";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { createSigningIdentity, identityAuthorityDigest } from "@amble/relay/e2ee";
import { PairingSnapshot, closeTestSnapshots } from "../../pairing/client-identity/testing.js";
import { PrivatePreviewHost } from "./host.js";
import { removeTempDirSync } from "../../../test-utils/temp-dir.js";

const homes: string[] = [];
afterEach(() => {
  closeTestSnapshots();
  for (const home of homes.splice(0)) removeTempDirSync(home);
  vi.useRealTimers();
});

type ExternalRouter = (socket: unknown, raw: unknown) => boolean;

function setup(admitExternal?: ExternalRouter) {
  vi.useFakeTimers();
  const home = path.join(tmpdir(), randomUUID());
  homes.push(home);
  const socket = Object.assign(new EventEmitter(), {
    send: vi.fn(async () => undefined),
    close: vi.fn(() => socket.emit("close")),
  });
  const host = new PrivatePreviewHost({
    pairings: new PairingSnapshot(home),
    serverId: "host",
    home,
    resolve: () => null,
    launch: async () => {},
    isConfiguredService: async () => false,
    ...(admitExternal ? { admitExternal } : {}),
  });
  return { socket, host };
}

function flush() {
  return vi.advanceTimersByTimeAsync(0);
}

test("a claimed stream frame is handed off with no preview denial", async () => {
  const calls: unknown[] = [];
  const { socket, host } = setup((target, raw) => {
    calls.push({ target, raw });
    return true;
  });
  const frame = JSON.stringify({
    type: "amble.stream.open",
    credential: "paired",
    sourceId: "unity-my-game",
    grant: "view",
  });
  host.attach(socket, frame);
  await flush();
  expect(calls).toEqual([{ target: socket, raw: frame }]);
  expect(socket.send).not.toHaveBeenCalled();
  expect(socket.close).not.toHaveBeenCalled();
  host.close();
});

test("a declined stream frame keeps the existing preview admission path", async () => {
  const routed: unknown[] = [];
  const { socket, host } = setup((_target, raw) => {
    routed.push(raw);
    return false;
  });
  host.attach(socket, JSON.stringify({ type: "amble.preview.open", credential: "invalid" }));
  await flush();
  expect(routed).toHaveLength(1);
  expect(socket.send).toHaveBeenCalledWith(
    JSON.stringify({ type: "amble.preview.denied", code: "PREVIEW_ACCESS_DENIED" }),
  );
  await flush();
  expect(socket.close).toHaveBeenCalledWith(4003, "PREVIEW_ACCESS_DENIED");
  host.close();
});

test("a throwing router closes the socket fail-closed", async () => {
  const { socket, host } = setup(() => {
    throw new Error("router failed");
  });
  host.attach(socket, JSON.stringify({ type: "amble.stream.open", credential: "x" }));
  await flush();
  expect(socket.send).not.toHaveBeenCalled();
  expect(socket.close).toHaveBeenCalledWith(4003, "PREVIEW_ACCESS_DENIED");
  host.close();
});

test("identity challenges are answered before the external router runs", async () => {
  const routed: unknown[] = [];
  const { socket, host } = setup((_target, raw) => {
    routed.push(raw);
    return true;
  });
  host.attach(
    socket,
    JSON.stringify({
      type: "amble.identity.challenge",
      operation: "preview.link",
      authorityDigest: identityAuthorityDigest("credential"),
      publicKey: createSigningIdentity().publicKey,
    }),
  );
  await flush();
  expect(routed).toHaveLength(0);
  expect(socket.send).toHaveBeenCalledTimes(1);
  expect(socket.close).not.toHaveBeenCalled();
  host.close();
});
