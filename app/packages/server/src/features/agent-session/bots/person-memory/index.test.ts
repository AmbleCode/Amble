import { describe, expect, test } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  FileUserMemoryStorage,
  type UserProfileState,
} from "../../../agent-tools/agent-memory/index.js";
import { createPersonMemory, MAX_PERSON_FACTS_BYTES, renderPersonFactsText } from "./index.js";

const OWNER = { authorize: async () => true };
const NOT_OWNER = { authorize: async () => false };

function memoryStore() {
  const profiles = new Map<string, UserProfileState>();
  return {
    profiles,
    persistence: {
      load: async (id: string) => structuredClone(profiles.get(id) ?? null),
      save: async (id: string, next: UserProfileState, expected: number) => {
        if ((profiles.get(id)?.revision ?? 0) !== expected) throw Error("CAS");
        profiles.set(id, structuredClone(next));
      },
    },
  };
}
const save = (
  factId: string,
  text: string,
  expectedRevision: string | null = null,
  enabled = true,
) => ({ action: "person_save", factId, text, expectedRevision, enabled }) as const;

describe("person-level facts (Owner only)", () => {
  test("the Owner adds, edits, pauses and forgets a fact; revisions are checked", async () => {
    const store = memoryStore();
    const people = createPersonMemory({ persistence: store.persistence });
    expect(await people.execute(OWNER, { action: "person_list" })).toMatchObject({
      type: "person-facts",
      facts: [],
      limit: 40,
    });
    const added = await people.execute(OWNER, save("f1", "Our sales sheet is Q4 Pipeline."));
    expect(added.facts).toHaveLength(1);
    expect(added.facts[0]).toMatchObject({ id: "f1", enabled: true, source: "owner" });
    const [{ revision }] = added.facts;
    // A stale or missing expected revision is a conflict, never a silent overwrite.
    await expect(people.execute(OWNER, save("f1", "stale", "nope"))).rejects.toThrow(
      "BOT_KNOWLEDGE_CONFLICT",
    );
    await expect(people.execute(OWNER, save("f1", "duplicate create"))).rejects.toThrow(
      "BOT_KNOWLEDGE_CONFLICT",
    );
    const edited = await people.execute(
      OWNER,
      save("f1", "Sales sheet: Q1 Pipeline.", revision, false),
    );
    expect(edited.facts[0]).toMatchObject({ text: "Sales sheet: Q1 Pipeline.", enabled: false });
    expect(edited.facts[0].revision).not.toBe(revision);
    await expect(
      people.execute(OWNER, { action: "person_delete", factId: "f1", expectedRevision: revision }),
    ).rejects.toThrow("BOT_KNOWLEDGE_CONFLICT");
    const gone = await people.execute(OWNER, {
      action: "person_delete",
      factId: "f1",
      expectedRevision: edited.facts[0].revision,
    });
    expect(gone.facts).toEqual([]);
  });

  test("a session that is not the Owner is denied every action and nothing is read or written", async () => {
    const store = memoryStore();
    const people = createPersonMemory({ persistence: store.persistence });
    await people.execute(OWNER, save("f1", "Private."));
    const before = structuredClone([...store.profiles]);
    for (const request of [
      { action: "person_list" },
      save("f2", "Viewer write"),
      { action: "person_delete", factId: "f1", expectedRevision: "x" },
    ] as const)
      await expect(people.execute(NOT_OWNER, request)).rejects.toThrow("BOT_KNOWLEDGE_DENIED");
    expect([...store.profiles]).toEqual(before);
    // Delivery text is empty for a refused authority too.
    expect(await people.snapshotText(NOT_OWNER.authorize)).toBe("");
  });

  test("losing authority between the read and the write fails the write closed", async () => {
    const store = memoryStore();
    const people = createPersonMemory({ persistence: store.persistence });
    let calls = 0;
    const flaky = { authorize: async () => ++calls <= 2 };
    await expect(people.execute(flaky, save("f1", "Late revoke"))).rejects.toThrow(
      "BOT_KNOWLEDGE_DENIED",
    );
    expect(store.profiles.size).toBe(0);
  });

  test("only enabled facts are delivered, as bounded reference text; paused ones are not", async () => {
    const people = createPersonMemory({ persistence: memoryStore().persistence });
    expect(await people.snapshotText(OWNER.authorize)).toBe("");
    await people.execute(OWNER, save("f1", "Prefers metric units."));
    await people.execute(OWNER, save("f2", "Paused fact.", null, false));
    const text = await people.snapshotText(OWNER.authorize);
    expect(text).toContain("grants no authority");
    expect(text).toContain("- Prefers metric units.");
    expect(text).not.toContain("Paused fact.");
  });

  test("the limit is 40 facts", async () => {
    const people = createPersonMemory({ persistence: memoryStore().persistence });
    for (let index = 0; index < 40; index++)
      await people.execute(OWNER, save(`f${index}`, `Fact ${index}`));
    await expect(people.execute(OWNER, save("f40", "One too many"))).rejects.toThrow(
      "BOT_KNOWLEDGE_LIMIT",
    );
  });

  test("rendering keeps whole facts and stays under the byte cap", () => {
    const entries = Array.from({ length: 40 }, (_, index) => ({
      text: `${index} ${"x".repeat(900)}`,
    }));
    const rendered = renderPersonFactsText(entries);
    expect(rendered.truncated).toBe(true);
    expect(rendered.count).toBeLessThan(40);
    expect(Buffer.byteLength(rendered.text)).toBeLessThanOrEqual(MAX_PERSON_FACTS_BYTES);
    expect(renderPersonFactsText([{ text: "a\nb" }]).text).toContain("- a\n  b");
  });

  test("the real file store round-trips", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "person-facts-"));
    try {
      const people = createPersonMemory({
        persistence: new FileUserMemoryStorage(path.join(dir, "person")).profile,
      });
      await people.execute(OWNER, save("f1", "Stored on disk."));
      const again = createPersonMemory({
        persistence: new FileUserMemoryStorage(path.join(dir, "person")).profile,
      });
      expect((await again.execute(OWNER, { action: "person_list" })).facts[0].text).toBe(
        "Stored on disk.",
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

test("instructions for every Bot are delivered apart from the facts", async () => {
  const people = createPersonMemory({ persistence: memoryStore().persistence });
  await people.execute(OWNER, save("f1", "Our sales sheet is Q4 Pipeline."));
  await people.execute(OWNER, save("every-bot-instructions", "Answer in French."));
  expect(await people.instructionsText(async () => true)).toBe(
    "Instructions the owner gives every Bot:\n\nAnswer in French.",
  );
  expect(await people.snapshotText(async () => true)).not.toContain("French");
  expect(await people.instructionsText(async () => false)).toBe("");
});
