import { expect, it, vi } from "vitest";
import { createResponsibilityDraftStore } from "./storage";

function fixture() {
  const values = new Map<string, string>();
  const storage = {
    getItem: vi.fn(async (key: string) => values.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => {
      values.set(key, value);
    }),
  };
  return { values, storage, drafts: createResponsibilityDraftStore(storage) };
}

it("persists the exact prepared identity across store recreation and isolates conversations", async () => {
  const { storage, drafts } = fixture();
  const prepared = JSON.stringify({
    requestId: "original",
    digest: "immutable",
    intent: "reviewed",
  });
  await drafts.write("dot/host/workspace/agent/model", null, prepared);
  expect(await createResponsibilityDraftStore(storage).read("dot/host/workspace/agent/model")).toBe(
    prepared,
  );
  expect(await drafts.read("dot/host/workspace/other/model")).toBeNull();
});

it("refuses stale writers without replacing an uncertain request", async () => {
  const { storage, drafts } = fixture();
  await drafts.write("scope", null, "original request");
  await expect(drafts.write("scope", null, "replacement request")).rejects.toThrow(
    "SONG_RESPONSIBILITY_DRAFT_CONFLICT",
  );
  expect(storage.setItem).toHaveBeenCalledTimes(1);
  expect(await drafts.read("scope")).toBe("original request");
});

it("serializes competing writes and allows only the matching expected value", async () => {
  const { drafts } = fixture();
  const results = await Promise.allSettled([
    drafts.write("scope", null, "first"),
    drafts.write("scope", null, "second"),
  ]);
  expect(results.map((result) => result.status)).toEqual(["fulfilled", "rejected"]);
  await drafts.write("scope", "first", "confirmed first");
  expect(await drafts.read("scope")).toBe("confirmed first");
});

it("serializes a held write across two stores sharing the same native backend without browser locks", async () => {
  const { storage, values } = fixture();
  let entered!: () => void, release!: () => void;
  const staging = new Promise<void>((resolve) => {
    entered = resolve;
  });
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  storage.setItem.mockImplementationOnce(async (key, value) => {
    entered();
    await held;
    values.set(key, value);
  });
  const noBrowserLock = async (_key: string, run: () => Promise<void>) => run();
  const first = createResponsibilityDraftStore(storage, noBrowserLock);
  const second = createResponsibilityDraftStore(storage, noBrowserLock);
  const original = first.write("scope", null, "exact original uncertain request");
  await staging;
  const replacement = Promise.allSettled([second.write("scope", null, "replacement request")]);
  let writesWhileHeld = 0;
  try {
    // Let the competing store attempt its lane while the first backend write is held.
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    writesWhileHeld = storage.setItem.mock.calls.length;
  } finally {
    release();
    await original;
  }
  const [result] = await replacement;
  expect(writesWhileHeld).toBe(1);
  expect(result).toMatchObject({
    status: "rejected",
    reason: new Error("SONG_RESPONSIBILITY_DRAFT_CONFLICT"),
  });
  expect(storage.setItem).toHaveBeenCalledOnce();
  expect(await second.read("scope")).toBe("exact original uncertain request");
});

it("retains data when persistence reports failure after committing", async () => {
  const { storage, drafts } = fixture();
  const save = storage.setItem.getMockImplementation()!;
  storage.setItem.mockImplementationOnce(async (key, value) => {
    await save(key, value);
    throw new Error("lost acknowledgement");
  });
  await expect(drafts.write("scope", null, "uncertain original")).rejects.toThrow();
  expect(await createResponsibilityDraftStore(storage).read("scope")).toBe("uncertain original");
});

it("fails closed on oversized saved data without deleting it", async () => {
  const { storage, drafts } = fixture();
  storage.getItem.mockResolvedValueOnce("x".repeat(256_001));
  await expect(drafts.read("scope")).rejects.toThrow("SONG_RESPONSIBILITY_DRAFT_INVALID");
  expect(storage.setItem).not.toHaveBeenCalled();
});
