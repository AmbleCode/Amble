import { beforeEach, expect, test, vi } from "vitest";

vi.mock("@/storage/legacy-key-storage", () => ({
  default: {
    getItem: async () => null,
    setItem: async () => undefined,
    removeItem: async () => undefined,
  },
}));

import { syncHostBotLook, type LookSyncPorts } from "./look-sync";
import { chooseBotLook, rawBotLook, useBotLookStore } from "./look-store";

const A = "computer-a";
const B = "computer-b";
const ports = (
  read: LookSyncPorts["read"],
  write: LookSyncPorts["write"],
  current = () => true,
): LookSyncPorts => ({ read, write, current });
beforeEach(() => {
  useBotLookStore.setState({
    deviceLook: null,
    byHost: {},
    pendingByHost: {},
    seededByHost: {},
    lastHost: null,
  });
});

test("a read stores what the computer holds and sends no write", async () => {
  const read = vi.fn(async () => "orb");
  const write = vi.fn(async (look: string) => look);
  expect(await syncHostBotLook(A, ports(read, write))).toBe("synced");
  expect(read).toHaveBeenCalledOnce();
  expect(write).not.toHaveBeenCalled();
  expect(rawBotLook(useBotLookStore.getState(), A)).toBe("orb");
});

test("an unknown id on the computer is cached as saved and never written back", async () => {
  const read = vi.fn(async () => "a-later-look");
  const write = vi.fn(async (look: string) => look);
  expect(await syncHostBotLook(A, ports(read, write))).toBe("synced");
  expect(useBotLookStore.getState().byHost[A]).toBe("a-later-look");
  expect(useBotLookStore.getState().pendingByHost).toEqual({});
  expect(write).not.toHaveBeenCalled();
});

test("a pending choice is sent, then cleared; last write wins at the computer", async () => {
  chooseBotLook("orb", A);
  const read = vi.fn(async () => "orb");
  const write = vi.fn(async (look: string) => look);
  expect(await syncHostBotLook(A, ports(read, write))).toBe("synced");
  expect(write).toHaveBeenCalledExactlyOnceWith("orb");
  expect(read).not.toHaveBeenCalled();
  expect(useBotLookStore.getState().pendingByHost).toEqual({});
  expect(useBotLookStore.getState().byHost[A]).toBe("orb");
});

test("a choice made while a write is in flight is sent next, not lost", async () => {
  chooseBotLook("orb", A);
  let calls = 0;
  const write = vi.fn(async (_look: string) => {
    calls += 1;
    if (calls === 1) chooseBotLook("pet", A);
    return calls === 1 ? "orb" : "pet";
  });
  expect(
    await syncHostBotLook(
      A,
      ports(async () => null, write),
    ),
  ).toBe("synced");
  expect(write).toHaveBeenCalledTimes(2);
  expect(write).toHaveBeenLastCalledWith("pet");
  expect(useBotLookStore.getState().byHost[A]).toBe("pet");
});

test("a missing host or failed write leaves the cache and the pending choice untouched", async () => {
  useBotLookStore.setState({ byHost: { [A]: "orb" } });
  chooseBotLook("pet", A);
  const read = vi.fn(async () => {
    throw new Error("BOT_LOOK_UNAVAILABLE");
  });
  const write = vi.fn(async () => {
    throw new Error("BOT_LOOK_UNAVAILABLE");
  });
  expect(await syncHostBotLook(A, ports(read, write))).toBe("unavailable");
  const state = useBotLookStore.getState();
  expect(state.byHost[A]).toBe("pet");
  expect(state.pendingByHost[A]).toBe("pet");
  expect(rawBotLook(state, A)).toBe("pet");
});

test("a connection that ended applies nothing", async () => {
  const read = vi.fn(async () => "orb");
  expect(
    await syncHostBotLook(
      A,
      ports(
        read,
        async (look: string) => look,
        () => false,
      ),
    ),
  ).toBe("stale");
  expect(useBotLookStore.getState().byHost).toEqual({});
});

test("an empty computer is seeded once from a choice made on this device", async () => {
  useBotLookStore.setState({ deviceLook: "orb" });
  const read = vi.fn(async () => null);
  const write = vi.fn(async (look: string) => look);
  expect(await syncHostBotLook(A, ports(read, write))).toBe("synced");
  expect(read).toHaveBeenCalledOnce();
  expect(write).toHaveBeenCalledExactlyOnceWith("orb");
  expect(useBotLookStore.getState().byHost[A]).toBe("orb");
  expect(useBotLookStore.getState().seededByHost[A]).toBe(true);
  // A second run reads and writes nothing: seeding happens once.
  write.mockClear();
  expect(await syncHostBotLook(A, ports(read, write))).toBe("synced");
  expect(write).not.toHaveBeenCalled();
});

test("a device value never overrides a computer that already holds one", async () => {
  useBotLookStore.setState({ deviceLook: "orb" });
  const read = vi.fn(async () => "pet");
  const write = vi.fn(async (look: string) => look);
  expect(await syncHostBotLook(A, ports(read, write))).toBe("synced");
  expect(write).not.toHaveBeenCalled();
  expect(useBotLookStore.getState().byHost[A]).toBe("pet");
});

test("only a look this build can draw is ever seeded", async () => {
  useBotLookStore.setState({ deviceLook: "face" });
  const read = vi.fn(async () => null);
  const write = vi.fn(async (look: string) => look);
  expect(await syncHostBotLook(A, ports(read, write))).toBe("synced");
  expect(write).not.toHaveBeenCalled();
  expect(useBotLookStore.getState().byHost).toEqual({});
});

test("a pending choice for one computer is never sent to another", async () => {
  chooseBotLook("orb", A);
  const read = vi.fn(async () => "pet");
  const write = vi.fn(async (look: string) => look);
  expect(await syncHostBotLook(B, ports(read, write))).toBe("synced");
  expect(write).not.toHaveBeenCalled();
  expect(useBotLookStore.getState().byHost).toMatchObject({ [A]: "orb" });
  expect(useBotLookStore.getState().pendingByHost).toEqual({ [A]: "orb" });
});
