import { beforeEach, expect, test, vi } from "vitest";

const memory = vi.hoisted(() => new Map<string, string>());
vi.mock("@/storage/legacy-key-storage", () => ({
  default: {
    getItem: async (key: string) => memory.get(key) ?? null,
    setItem: async (key: string, value: string) => void memory.set(key, value),
    removeItem: async (key: string) => void memory.delete(key),
  },
}));

import { readBotLook } from "../look/bot-look";
import {
  BOT_LOOK_STORAGE_KEY,
  chooseBotLook,
  isSelectableBotLook,
  rawBotLook,
  useBotLookStore,
} from "./look-store";

const A = "computer-a";
const B = "computer-b";
const initial = () => ({
  deviceLook: null,
  byHost: {},
  pendingByHost: {},
  seededByHost: {},
  lastHost: null,
});
beforeEach(() => {
  memory.clear();
  useBotLookStore.setState(initial());
});

test("only pet and orb are selectable; reserved and unknown ids are not", () => {
  expect(isSelectableBotLook("pet")).toBe(true);
  expect(isSelectableBotLook("orb")).toBe(true);
  for (const id of ["face", "mascot-static", "future", "", null, 3]) {
    expect(isSelectableBotLook(id)).toBe(false);
  }
  chooseBotLook("face" as never, A);
  expect(useBotLookStore.getState().byHost).toEqual({});
  expect(useBotLookStore.getState().deviceLook).toBeNull();
});

test("a choice is saved for one computer and waits to be sent to it", () => {
  chooseBotLook("orb", A);
  const state = useBotLookStore.getState();
  expect(state.byHost).toEqual({ [A]: "orb" });
  expect(state.pendingByHost).toEqual({ [A]: "orb" });
  expect(state.deviceLook).toBeNull();
  expect(rawBotLook(state, A)).toBe("orb");
  expect(rawBotLook(state, B)).toBeNull();
});

test("a computer never reads another computer's look", () => {
  useBotLookStore.setState({ byHost: { [A]: "orb", [B]: "pet" } });
  expect(rawBotLook(useBotLookStore.getState(), A)).toBe("orb");
  expect(rawBotLook(useBotLookStore.getState(), B)).toBe("pet");
  expect(rawBotLook(useBotLookStore.getState(), "computer-c")).toBeNull();
});

test("with no computer in view a choice stays on this device and is never pending", () => {
  chooseBotLook("orb", null);
  const state = useBotLookStore.getState();
  expect(state.deviceLook).toBe("orb");
  expect(state.pendingByHost).toEqual({});
  expect(rawBotLook(state, null)).toBe("orb");
  // Before a computer answers, the device choice draws; its own saved value then wins.
  expect(rawBotLook(state, A)).toBe("orb");
  useBotLookStore.getState().acceptHostValue(A, "pet");
  expect(rawBotLook(useBotLookStore.getState(), A)).toBe("pet");
});

test("an id this build does not know reads as the default and is kept exactly as saved", () => {
  useBotLookStore.getState().acceptHostValue(A, "a-later-look");
  const raw = rawBotLook(useBotLookStore.getState(), A);
  expect(raw).toBe("a-later-look");
  expect(readBotLook(raw)).toEqual({ id: "pet", raw: "a-later-look", drawn: false });
  // Reading again, and an unrelated state change, never rewrite it.
  useBotLookStore.getState().setLastHost(A);
  expect(useBotLookStore.getState().byHost[A]).toBe("a-later-look");
  expect(useBotLookStore.getState().pendingByHost).toEqual({});
});

test("a computer's value does not overwrite a choice that is still waiting to be sent", () => {
  chooseBotLook("orb", A);
  useBotLookStore.getState().acceptHostValue(A, "pet");
  expect(useBotLookStore.getState().byHost[A]).toBe("orb");
  // Only the choice that was sent is cleared; a newer one stays.
  useBotLookStore.getState().clearPending(A, "pet");
  expect(useBotLookStore.getState().pendingByHost[A]).toBe("orb");
  useBotLookStore.getState().clearPending(A, "orb");
  expect(useBotLookStore.getState().pendingByHost).toEqual({});
});

test("a null answer (no look or an unreadable file) never erases a working cache", () => {
  useBotLookStore.setState({ byHost: { [A]: "orb", [B]: "pet" } });
  useBotLookStore.getState().acceptHostValue(A, null);
  expect(useBotLookStore.getState().byHost).toEqual({ [A]: "orb", [B]: "pet" });
});

test("the device cache is saved under amble-bot-look-v1 and rehydrates; junk fields are ignored alone", async () => {
  useBotLookStore.getState().setLastHost(A);
  chooseBotLook("orb", A);
  await vi.waitFor(() => expect(memory.has(BOT_LOOK_STORAGE_KEY)).toBe(true));
  const saved = JSON.parse(memory.get(BOT_LOOK_STORAGE_KEY) ?? "{}");
  expect(saved.state).toMatchObject({
    deviceLook: null,
    byHost: { [A]: "orb" },
    pendingByHost: { [A]: "orb" },
    seededByHost: {},
    lastHost: A,
  });
  useBotLookStore.setState(initial());
  memory.set(
    BOT_LOOK_STORAGE_KEY,
    JSON.stringify({
      state: {
        deviceLook: 7,
        byHost: { [A]: "future-look" },
        pendingByHost: "x",
        seededByHost: { [A]: true },
        lastHost: B,
      },
      version: 0,
    }),
  );
  await useBotLookStore.persist.rehydrate();
  const state = useBotLookStore.getState();
  expect(state.byHost).toEqual({ [A]: "future-look" });
  expect(state.deviceLook).toBeNull();
  expect(state.pendingByHost).toEqual({});
  expect(state.seededByHost).toEqual({ [A]: true });
  expect(state.lastHost).toBe(B);
});

test("the pre-host account cache becomes the device choice, so an empty computer can be seeded once", async () => {
  memory.set(
    BOT_LOOK_STORAGE_KEY,
    JSON.stringify({
      state: {
        deviceLook: null,
        byAccount: { "account-1": "pet" },
        pendingByAccount: { "account-1": "orb" },
        lastUserId: "account-1",
      },
      version: 0,
    }),
  );
  await useBotLookStore.persist.rehydrate();
  const state = useBotLookStore.getState();
  // The newest choice wins: a pending one was made after the cached value.
  expect(state.deviceLook).toBe("orb");
  expect(state.byHost).toEqual({});
});
