import { expect, test } from "vitest";
import { createBotsDraftContextRepository } from "./context";

test("context survives reload with exact draft identity and cannot change after first Send", async () => {
  const entries = new Map<string, string>();
  const storage = {
    getItem: async (key: string) => entries.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      entries.set(key, value);
    },
    removeItem: async (key: string) => {
      entries.delete(key);
    },
  };
  const context = createBotsDraftContextRepository(storage);
  const instructions = "Specialist: Researcher\n\nSelected page snapshot: " + "a".repeat(100000);
  await context.save("draft", instructions);
  await context.save("draft", instructions);
  await expect(createBotsDraftContextRepository(storage).load("draft")).resolves.toBe(instructions);
  await expect(context.load("other")).resolves.toBeNull();
  await expect(context.save("draft", "Changed instructions")).rejects.toThrow(
    /Start a new chat.*SONG_DRAFT_CONTEXT_CONFLICT/,
  );
  const parallel = await Promise.allSettled([
    context.save("parallel", "Original context"),
    context.save("parallel", "Different context"),
  ]);
  expect(parallel.map((result) => result.status)).toEqual(["fulfilled", "rejected"]);
  await expect(context.load("parallel")).resolves.toBe("Original context");
  const key = [...entries.keys()][0];
  entries.set(key, JSON.stringify({ draftId: "another", instructions }));
  await expect(context.load("draft")).rejects.toThrow("SONG_DRAFT_CONTEXT_INVALID");
  entries.set(key, "private context in malformed JSON");
  await expect(context.load("draft")).rejects.toThrow(/^SONG_DRAFT_CONTEXT_INVALID$/);
});
