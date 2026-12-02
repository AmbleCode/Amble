import { expect, test, vi } from "vitest";
vi.mock("electron", () => ({ ipcMain: {} }));
import { createRecipientConsentHandler } from "./recipient-consent.js";
import { RECIPIENT_DISCLOSURE_VERSION } from "@getpaseo/server/host-distribution";

test("authorization precedes request inspection and all storage effects", async () => {
  const registry = { list: vi.fn(), decide: vi.fn() };
  const handler = createRecipientConsentHandler(registry, () => false);
  await expect(
    handler(
      {},
      new Proxy(
        {},
        {
          get() {
            throw new Error("read");
          },
        },
      ),
    ),
  ).rejects.toThrow("AUTH_REQUIRED");
  expect(registry.list).not.toHaveBeenCalled();
  expect(registry.decide).not.toHaveBeenCalled();
});

test("grant requires exact bounded shape and the displayed policy version", async () => {
  const registry = { list: vi.fn(async () => []), decide: vi.fn(async () => {}) };
  const handler = createRecipientConsentHandler(registry, () => true);
  const input = {
    action: "decide",
    id: "a".repeat(64),
    granted: true,
    disclosureVersion: RECIPIENT_DISCLOSURE_VERSION,
  };
  for (const invalid of [
    { ...input, extra: true },
    { ...input, disclosureVersion: "old" },
    { ...input, granted: 1 },
    { ...input, id: "../../file" },
  ])
    await expect(handler({}, invalid)).rejects.toThrow("REQUEST_INVALID");
  expect(registry.decide).not.toHaveBeenCalled();
  await expect(handler({}, input)).resolves.toEqual([]);
  expect(registry.decide).toHaveBeenCalledExactlyOnceWith(input.id, true);
});

test("disk errors expose a bounded diagnostic without private paths", async () => {
  const handler = createRecipientConsentHandler(
    {
      list: async () => {
        throw new Error("secret /Users/private");
      },
      decide: vi.fn(),
    },
    () => true,
  );
  await expect(handler({}, { action: "list" })).rejects.toThrow(
    /^MAC_APP_STORE_RECIPIENT_STATE_INVALID$/,
  );
});
