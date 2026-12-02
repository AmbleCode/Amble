import { expect, test, vi } from "vitest";
import { createBotsSendReviews, type BotsSendReview } from "./review-repository";

const record = (): BotsSendReview => ({
  version: 1,
  draftId: "draft",
  serverId: "host",
  snapshot: "linked metadata",
  provider: "claude",
  intent: {
    draftId: "draft",
    dotId: "dot",
    spaceIds: ["space"],
    defaultSpaceId: "space",
    pageMode: "read",
    managedConnections: false,
    policy: { research: false, memory: false, learning: false, skillDelivery: false },
  },
  approved: "exact signature",
  locked: false,
});
function memory() {
  const values = new Map<string, string>();
  return {
    values,
    getItem: async (key: string) => values.get(key) ?? null,
    setItem: vi.fn(async (key: string, value: string) => {
      values.set(key, value);
    }),
    removeItem: async (key: string) => {
      values.delete(key);
    },
  };
}
test("restores exact per-computer choices after leaving the draft", async () => {
  const storage = memory();
  const repository = createBotsSendReviews(storage);
  await repository.save(record());
  expect(await createBotsSendReviews(storage).load("draft", "host")).toEqual(record());
  expect(await repository.load("draft", "other-host")).toBeNull();
});
test("creation checkpoint permanently fences changed grant/provider/snapshot retries", async () => {
  const storage = memory();
  const repository = createBotsSendReviews(storage);
  await repository.save({ ...record(), locked: true });
  for (const changed of [
    { ...record(), provider: "codex" },
    { ...record(), snapshot: "other metadata" },
    { ...record(), intent: { ...record().intent, pageMode: "write" as const } },
  ])
    await expect(repository.save(changed)).rejects.toThrow("SONG_CREATION_REVIEW_LOCKED");
  expect((await repository.save(record())).locked).toBe(true);
});
test("concurrent old form updates cannot unlock or replace the creation checkpoint", async () => {
  const storage = memory();
  const first = createBotsSendReviews(storage);
  const second = createBotsSendReviews(storage);
  const results = await Promise.allSettled([
    first.save({ ...record(), locked: true }),
    second.save({ ...record(), provider: "codex" }),
  ]);
  expect(results.map((result) => result.status)).toEqual(["fulfilled", "rejected"]);
  expect((await second.load("draft", "host"))?.provider).toBe("claude");
});
test("failed persistence never advertises a checkpoint", async () => {
  const storage = memory();
  storage.setItem.mockRejectedValue(new Error("disk"));
  const repository = createBotsSendReviews(storage);
  await expect(repository.save({ ...record(), locked: true })).rejects.toThrow("disk");
  expect(await repository.load("draft", "host")).toBeNull();
});
