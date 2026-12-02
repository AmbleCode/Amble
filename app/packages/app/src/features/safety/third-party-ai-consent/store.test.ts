import { expect, test } from "vitest";
import type { StateStorage } from "zustand/middleware";
import { createThirdPartyAiConsent } from "./store";

function memoryStorage(initial: Record<string, string>): StateStorage {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (name) => map.get(name) ?? null,
    setItem: (name, value) => void map.set(name, value),
    removeItem: (name) => void map.delete(name),
  };
}

const KEY = "amble-third-party-ai-consent-v1";

test("a stored retired `managed-ai` grant is read without error and ignored", async () => {
  const storage = memoryStorage({
    [KEY]: JSON.stringify({
      state: { grantedProviderIds: ["managed-ai", "managed-voice"] },
      version: 0,
    }),
  });
  const store = createThirdPartyAiConsent(storage);
  await store.persist.rehydrate();
  expect(store.getState().grantedProviderIds).toEqual(["managed-voice"]);
});

test("a record holding only the retired id leaves no grants", async () => {
  const storage = memoryStorage({
    [KEY]: JSON.stringify({ state: { grantedProviderIds: ["managed-ai"] }, version: 0 }),
  });
  const store = createThirdPartyAiConsent(storage);
  await store.persist.rehydrate();
  expect(store.getState().grantedProviderIds).toEqual([]);
});
