import { expect, test, vi } from "vitest";
import { createFirstLoadWalkthroughOffer, type WalkthroughOfferStorage } from "./first-load";

function storage() {
  let value: string | null = null;
  return {
    read: vi.fn(async () => value),
    markOffered: vi.fn(async () => {
      value = "1";
    }),
  } satisfies WalkthroughOfferStorage;
}

test("shows one first-session offer and remembers presentation even when ignored", async () => {
  const saved = storage();
  const firstSession = createFirstLoadWalkthroughOffer(saved);
  expect(saved.read).not.toHaveBeenCalled();
  expect(firstSession.getSnapshot()).toBe(false);
  await firstSession.initialize();
  expect(firstSession.getSnapshot()).toBe(true);
  expect(saved.markOffered).toHaveBeenCalledOnce();
  await firstSession.initialize();
  expect(saved.read).toHaveBeenCalledOnce();
  const laterSession = createFirstLoadWalkthroughOffer(saved);
  await laterSession.initialize();
  expect(laterSession.getSnapshot()).toBe(false);
  expect(saved.markOffered).toHaveBeenCalledOnce();
});

test("clicking consumes this session's button and disposed subscribers receive nothing", async () => {
  const offer = createFirstLoadWalkthroughOffer(storage());
  const listener = vi.fn();
  const unsubscribe = offer.subscribe(listener);
  await offer.initialize();
  expect(listener).toHaveBeenCalledOnce();
  offer.dismiss();
  expect(offer.getSnapshot()).toBe(false);
  expect(listener).toHaveBeenCalledTimes(2);
  unsubscribe();
  offer.dismiss();
  expect(listener).toHaveBeenCalledTimes(2);
});

test("opening the Settings refresher first consumes a pending or future offer", async () => {
  const saved = storage();
  const offer = createFirstLoadWalkthroughOffer(saved);
  offer.dismiss();
  await offer.initialize();
  expect(offer.getSnapshot()).toBe(false);
  expect(saved.markOffered).toHaveBeenCalledOnce();
  const nextSession = createFirstLoadWalkthroughOffer(saved);
  await nextSession.initialize();
  expect(nextSession.getSnapshot()).toBe(false);
});

test("a late storage response cannot resurrect a consumed offer", async () => {
  let finish!: (value: string | null) => void;
  const saved = {
    read: vi.fn(
      () =>
        new Promise<string | null>((resolve) => {
          finish = resolve;
        }),
    ),
    markOffered: vi.fn(async () => {}),
  };
  const offer = createFirstLoadWalkthroughOffer(saved);
  const pending = offer.initialize();
  offer.dismiss();
  finish(null);
  await pending;
  expect(offer.getSnapshot()).toBe(false);
  expect(saved.read).toHaveBeenCalledOnce();
});

test.each(["read", "markOffered"] as const)(
  "storage %s failure keeps optional help out of startup",
  async (operation) => {
    const saved = storage();
    saved[operation].mockRejectedValueOnce(new Error("unavailable storage"));
    const offer = createFirstLoadWalkthroughOffer(saved);
    await expect(offer.initialize()).resolves.toBeUndefined();
    expect(offer.getSnapshot()).toBe(false);
  },
);
