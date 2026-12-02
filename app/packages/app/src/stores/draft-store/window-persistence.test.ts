import { expect, it } from "vitest";
import type { PersistStorage, StorageValue } from "zustand/middleware";
import type { z } from "zod";
import type { PersistedDraftStoreSchema } from "./migration";
import { createWindowMergedDraftStorage } from "./window-persistence";

type State = z.infer<typeof PersistedDraftStoreSchema>;

function record(text: string, updatedAt: number) {
  return { input: { text, attachments: [] }, lifecycle: "active" as const, updatedAt, version: 1 };
}

function createSharedStorage() {
  let saved: StorageValue<State> | null = null;
  const backing: PersistStorage<State> = {
    getItem: async () => saved,
    setItem: async (_name, value) => {
      saved = value;
    },
    removeItem: async () => {
      saved = null;
    },
  };
  let tail = Promise.resolve();
  const locks = {
    request: async (_name: string, callback: () => Promise<void>) => {
      const previous = tail;
      let release!: () => void;
      tail = new Promise<void>((resolve) => {
        release = resolve;
      });
      await previous;
      try {
        await callback();
      } finally {
        release();
      }
    },
  };
  return { backing, locks, read: () => saved };
}

it("keeps the newer moved draft when two windows checkpoint concurrently", async () => {
  const shared = createSharedStorage();
  const source = createWindowMergedDraftStorage(shared.backing, shared.locks);
  const detached = createWindowMergedDraftStorage(shared.backing, shared.locks);
  await Promise.all([source.getItem("paseo-drafts"), detached.getItem("paseo-drafts")]);
  await Promise.all([
    detached.setItem("paseo-drafts", { state: { drafts: { moved: record("new", 2) } } }),
    source.setItem("paseo-drafts", {
      state: { drafts: { moved: record("old", 1), other: record("other", 3) } },
    }),
  ]);
  expect(shared.read()?.state.drafts).toMatchObject({
    moved: { input: { text: "new" } },
    other: { input: { text: "other" } },
  });
});

it("still honors an explicit draft removal", async () => {
  const shared = createSharedStorage();
  const window = createWindowMergedDraftStorage(shared.backing, shared.locks);
  await window.getItem("paseo-drafts");
  await window.setItem("paseo-drafts", { state: { drafts: { removed: record("discard", 1) } } });
  await window.setItem("paseo-drafts", { state: { drafts: {} } });
  expect(shared.read()?.state.drafts).toEqual({});
});

it("keeps another window's create draft when this window still has none", async () => {
  const shared = createSharedStorage();
  const source = createWindowMergedDraftStorage(shared.backing, shared.locks);
  const detached = createWindowMergedDraftStorage(shared.backing, shared.locks);
  await Promise.all([source.getItem("paseo-drafts"), detached.getItem("paseo-drafts")]);
  await detached.setItem("paseo-drafts", {
    state: { createModalDraft: record("new", 2) },
  });
  await source.setItem("paseo-drafts", {
    state: { createModalDraft: null, drafts: { other: record("other", 3) } },
  });
  expect(shared.read()?.state.createModalDraft).toMatchObject({ input: { text: "new" } });
});
