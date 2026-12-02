import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StateStorage } from "zustand/middleware";
import {
  BADGE_RECOUNT_DELAY_MS,
  createAppBadgeController,
  type AppBadgeSources,
} from "./controller";
import { createAppBadgeStore } from "./store";

function memory(saved = new Map<string, string>()): StateStorage {
  return {
    getItem: async (key) => saved.get(key) ?? null,
    setItem: async (key, value) => void saved.set(key, value),
    removeItem: async (key) => void saved.delete(key),
  };
}

async function setup(sources: Partial<AppBadgeSources> = {}, saved?: Map<string, string>) {
  const store = createAppBadgeStore(memory(saved));
  await vi.waitFor(() => expect(store.persist.hasHydrated()).toBe(true));
  const show = vi.fn(async () => true);
  const controller = createAppBadgeController({
    store,
    sources: {
      readHosts: () => [{ serverId: "mac", live: false }],
      readItems: () => [],
      readDelivered: async () => [
        { id: "n1", receivedAt: 0, data: { serverId: "mac", agentId: "a", reason: "finished" } },
      ],
      show,
      ...sources,
    },
  });
  const settle = () => vi.advanceTimersByTimeAsync(BADGE_RECOUNT_DELAY_MS);
  return { store, show, controller, settle };
}

describe("app badge controller", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("counts a burst once and does not set an unchanged number again", async () => {
    const { controller, show, settle } = await setup();
    controller.schedule();
    controller.schedule();
    await settle();
    controller.schedule();
    await settle();
    expect(show.mock.calls).toEqual([[1]]);
    // A push may have set the number while the app was away.
    controller.reapply();
    await settle();
    expect(show.mock.calls).toEqual([[1], [1]]);
    controller.dispose();
  });

  it("leaves the number alone while the saved computers are still loading", async () => {
    const { controller, show, settle } = await setup({ readHosts: () => null });
    controller.reapply();
    await settle();
    expect(show).not.toHaveBeenCalled();
    controller.dispose();
  });

  it("clears the number when the choice is Off", async () => {
    const { controller, show, settle, store } = await setup();
    store.getState().setMode("off");
    controller.reapply();
    await settle();
    expect(show.mock.calls).toEqual([[0]]);
    controller.dispose();
  });

  it("records a refusal and tries again on the next count", async () => {
    const show = vi.fn(async () => false);
    const { controller, settle, store } = await setup({ show });
    controller.schedule();
    await settle();
    expect(store.getState().shown).toBe(false);
    controller.schedule();
    await settle();
    expect(show).toHaveBeenCalledTimes(2);
    controller.dispose();
  });

  it("restores the saved choice and remembered chats after a restart", async () => {
    const saved = new Map<string, string>();
    const first = await setup({ readItems: () => [] }, saved);
    first.store.getState().setMode("needs_you");
    first.store.getState().record({
      chats: { mac: [{ agentId: "a", waits: true }] },
      ledger: { mac: [{ agentId: "a", waits: true }] },
      cleared: {},
    });
    first.controller.dispose();
    const second = await setup({ readDelivered: async () => [] }, saved);
    second.controller.reapply();
    await second.settle();
    expect(second.store.getState().mode).toBe("needs_you");
    expect(second.show.mock.calls).toEqual([[1]]);
    second.controller.dispose();
  });

  it("does nothing after disposal", async () => {
    const { controller, show, settle } = await setup();
    controller.schedule();
    controller.dispose();
    await settle();
    expect(show).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
