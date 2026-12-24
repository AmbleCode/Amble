import { PairingSnapshot, closeTestSnapshots } from "../../pairing/client-identity/testing.js";
import { EventEmitter } from "node:events";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { PrivatePreviewHost } from "./host.js";
import { removeTempDirSync } from "../../../test-utils/temp-dir.js";

const homes: string[] = [];
afterEach(() => {
  closeTestSnapshots();
  for (const home of homes.splice(0)) removeTempDirSync(home);
  vi.useRealTimers();
});
function setup(send: () => Promise<void>) {
  vi.useFakeTimers();
  const home = path.join(tmpdir(), randomUUID());
  homes.push(home);
  const socket = Object.assign(new EventEmitter(), {
    send: vi.fn(send),
    close: vi.fn(() => socket.emit("close")),
  });
  const host = new PrivatePreviewHost({
    pairings: new PairingSnapshot(home),
    serverId: "host",
    home,
    resolve: () => null,
    launch: async () => {},
    isConfiguredService: async () => false,
  });
  host.attach(socket, JSON.stringify({ type: "amble.preview.open", credential: "invalid" }));
  return { socket, host };
}
test("failed admission delivers only a generic authenticated denial before closing", async () => {
  let delivered!: () => void;
  const { socket, host } = setup(
    () =>
      new Promise<void>((resolve) => {
        delivered = resolve;
      }),
  );
  await vi.advanceTimersByTimeAsync(0);
  expect(socket.send).toHaveBeenCalledWith(
    JSON.stringify({ type: "amble.preview.denied", code: "PREVIEW_ACCESS_DENIED" }),
  );
  expect(socket.close).not.toHaveBeenCalled();
  delivered();
  await vi.advanceTimersByTimeAsync(0);
  expect(socket.close).toHaveBeenCalledWith(4003, "PREVIEW_ACCESS_DENIED");
  host.close();
});
test.each(["rejected", "stalled"])("denial still closes a %s encrypted send", async (mode) => {
  const { socket, host } = setup(() =>
    mode === "rejected" ? Promise.reject(new Error("transport")) : new Promise<void>(() => {}),
  );
  await vi.advanceTimersByTimeAsync(1000);
  expect(socket.close).toHaveBeenCalledWith(4003, "PREVIEW_ACCESS_DENIED");
  host.close();
});
