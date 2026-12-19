// Adapted from Rakazo (elie222/rakazo), Apache-2.0. See NOTICE.
import { mkdtemp, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import {
  MemoryDocSchema,
  MemoryFactSchema,
  createBotMemoryService,
  createBotMemoryStore,
  docKey,
  parseMemoryMarkdown,
  recallMemory,
  renderMemoryMarkdown,
  type MemoryDoc,
  type MemoryFact,
  type MemoryScope,
} from "./index.js";

const directories: string[] = [];

afterEach(async () => {
  for (const directory of directories.splice(0)) {
    await rm(directory, { recursive: true, force: true });
  }
});

function memoryFact(
  id: string,
  text: string,
  createdAt: number,
  extra: Partial<Pick<MemoryFact, "source" | "archivedAt" | "updatedAt">> = {},
): MemoryFact {
  return {
    id,
    text,
    createdAt,
    updatedAt: extra.updatedAt ?? createdAt,
    ...(extra.source !== undefined ? { source: extra.source } : {}),
    ...(extra.archivedAt !== undefined ? { archivedAt: extra.archivedAt } : {}),
  };
}

function memoryDoc(input: Partial<MemoryDoc> = {}): MemoryDoc {
  return {
    version: 1,
    botId: input.botId ?? "bot-a",
    spaceId: input.spaceId ?? null,
    scope: input.scope ?? "isolated",
    facts: input.facts ?? [],
    archived: input.archived ?? [],
  };
}

async function fixture() {
  const directory = await mkdtemp(path.join(os.tmpdir(), "amble-bot-memory-"));
  directories.push(directory);
  let tick = 1000;
  let nextId = 1;
  const store = createBotMemoryStore(directory);
  const service = createBotMemoryService({
    store,
    now: () => {
      tick += 1;
      return tick;
    },
    newId: () => `fact-${nextId++}`,
  });
  return { directory, store, service };
}

describe("memory markdown notes", () => {
  test("roundtrips bullet and plain lines, trims and skips empty", () => {
    const parsed = parseMemoryMarkdown("- Likes tea\nPlain line\n\n  -  spaced  \n");
    expect(parsed).toEqual(["Likes tea", "Plain line", "spaced"]);
    expect(renderMemoryMarkdown(parsed)).toBe("- Likes tea\n- Plain line\n- spaced");
    expect(parseMemoryMarkdown(renderMemoryMarkdown(parsed))).toEqual(parsed);
    expect(renderMemoryMarkdown(["", "   ", "ok"])).toBe("- ok");
    expect(renderMemoryMarkdown(["two\nlines"])).toBe("- two lines");
  });

  test("bounds lengths and fact counts", () => {
    expect(parseMemoryMarkdown("x".repeat(2005))[0]).toHaveLength(2000);
    expect(renderMemoryMarkdown(["y".repeat(2005)])).toBe(`- ${"y".repeat(2000)}`);
    const many = Array.from({ length: 600 }, (_, i) => `fact ${i}`).join("\n");
    expect(parseMemoryMarkdown(many)).toHaveLength(500);
    expect(
      renderMemoryMarkdown(Array.from({ length: 600 }, (_, i) => `fact ${i}`)).split("\n"),
    ).toHaveLength(500);
  });
});

describe("memory contracts", () => {
  test("rejects empty, whitespace, multiline and oversized facts", () => {
    for (const text of ["", "   ", "a\r\nb", "x".repeat(2001)]) {
      expect(
        MemoryFactSchema.safeParse({
          id: "f1",
          text,
          createdAt: 0,
          updatedAt: 0,
        }).success,
      ).toBe(false);
    }
    const valid = memoryFact("f1", "Explicit fact", 10, { source: "owner" });
    expect(MemoryFactSchema.parse(valid)).toEqual(valid);
  });

  test("bounds active and archived arrays and requires a Space for shared docs", () => {
    const facts = Array.from({ length: 500 }, (_, i) => memoryFact(`f${i}`, `fact ${i}`, i));
    expect(MemoryDocSchema.safeParse(memoryDoc({ facts })).success).toBe(true);
    expect(
      MemoryDocSchema.safeParse(
        memoryDoc({ facts: [...facts, memoryFact("f500", "extra", 500)] }),
      ).success,
    ).toBe(false);
    expect(
      MemoryDocSchema.safeParse(
        memoryDoc({ archived: [...facts, memoryFact("a500", "extra", 500)] }),
      ).success,
    ).toBe(false);
    expect(
      MemoryDocSchema.safeParse(memoryDoc({ scope: "shared", spaceId: null })).success,
    ).toBe(false);
    expect(MemoryDocSchema.safeParse({ ...memoryDoc(), unexpected: true }).success).toBe(false);
  });
});

describe("recallMemory", () => {
  test("isolated docs are visible only to the owning bot", () => {
    const isolated = memoryDoc({
      botId: "bot-a",
      facts: [memoryFact("f1", "Private note", 10)],
    });
    expect(
      recallMemory({
        doc: isolated,
        asker: { botId: "bot-b", spaceId: null },
        budgetChars: 1000,
      }),
    ).toEqual({ facts: [], text: "", usedChars: 0, truncated: false });
    expect(
      recallMemory({
        doc: isolated,
        asker: { botId: "bot-a", spaceId: "space-1" },
        budgetChars: 1000,
      }).facts.map((fact) => fact.text),
    ).toEqual(["Private note"]);
  });

  test("shared docs are visible only in the same Space", () => {
    const shared = memoryDoc({
      botId: "bot-a",
      scope: "shared",
      spaceId: "space-1",
      facts: [memoryFact("f1", "Shared note", 10)],
    });
    expect(
      recallMemory({
        doc: shared,
        asker: { botId: "bot-b", spaceId: "space-1" },
        budgetChars: 1000,
      }).facts.map((fact) => fact.text),
    ).toEqual(["Shared note"]);
    expect(
      recallMemory({
        doc: shared,
        asker: { botId: "bot-b", spaceId: "space-2" },
        budgetChars: 1000,
      }).facts,
    ).toEqual([]);
    expect(
      recallMemory({
        doc: shared,
        asker: { botId: "bot-b", spaceId: null },
        budgetChars: 1000,
      }).facts,
    ).toEqual([]);
  });

  test("filters by all query tokens case-insensitively and ranks newest first", () => {
    const doc = memoryDoc({
      facts: [
        memoryFact("old", "Deploy uses staging cluster", 10),
        memoryFact("new", "Deploy uses production cluster", 30),
        memoryFact("tea", "Tea preference is green", 20),
      ],
    });
    expect(
      recallMemory({
        doc,
        asker: { botId: "bot-a", spaceId: null },
        budgetChars: 1000,
      }).facts.map((fact) => fact.id),
    ).toEqual(["new", "tea", "old"]);
    expect(
      recallMemory({
        doc,
        asker: { botId: "bot-a", spaceId: null },
        query: "DEPLOY staging",
        budgetChars: 1000,
      }).facts.map((fact) => fact.id),
    ).toEqual(["old"]);
    expect(
      recallMemory({
        doc,
        asker: { botId: "bot-a", spaceId: null },
        query: "deploy",
        budgetChars: 1000,
      }).facts.map((fact) => fact.id),
    ).toEqual(["new", "old"]);
    expect(
      recallMemory({
        doc,
        asker: { botId: "bot-a", spaceId: null },
        query: "missing",
        budgetChars: 1000,
      }),
    ).toEqual({ facts: [], text: "", usedChars: 0, truncated: false });
  });

  test("stops before exceeding the character budget and reports truncation", () => {
    const doc = memoryDoc({
      facts: [memoryFact("old", "bbbb", 10), memoryFact("new", "aaaa", 20)],
    });
    const first = recallMemory({
      doc,
      asker: { botId: "bot-a", spaceId: null },
      budgetChars: 6,
    });
    expect(first.facts.map((fact) => fact.id)).toEqual(["new"]);
    expect(first.text).toBe("- aaaa");
    expect(first.usedChars).toBe(6);
    expect(first.truncated).toBe(true);

    const none = recallMemory({
      doc,
      asker: { botId: "bot-a", spaceId: null },
      budgetChars: 5,
    });
    expect(none).toEqual({ facts: [], text: "", usedChars: 0, truncated: true });

    const both = recallMemory({
      doc,
      asker: { botId: "bot-a", spaceId: null },
      budgetChars: 20,
    });
    expect(both.text).toBe("- aaaa\n- bbbb");
    expect(both.usedChars).toBe(13);
    expect(both.truncated).toBe(false);

    const limited = recallMemory({
      doc,
      asker: { botId: "bot-a", spaceId: null },
      budgetChars: 1000,
      limit: 1,
    });
    expect(limited.facts.map((fact) => fact.id)).toEqual(["new"]);
    expect(limited.truncated).toBe(true);
  });
});

describe("bot memory service", () => {
  test("remember trims and dedupes exact trimmed active text", async () => {
    const { store, service } = await fixture();
    const first = await service.remember({
      botId: "bot-a",
      spaceId: null,
      scope: "isolated",
      text: "  Likes tea  ",
      source: "owner",
    });
    expect(first.created).toBe(true);
    expect(first.fact.text).toBe("Likes tea");
    expect(first.fact.source).toBe("owner");

    const second = await service.remember({
      botId: "bot-a",
      spaceId: null,
      scope: "isolated",
      text: "Likes tea",
    });
    expect(second.created).toBe(false);
    expect(second.fact.id).toBe(first.fact.id);

    const caseDifferent = await service.remember({
      botId: "bot-a",
      spaceId: null,
      scope: "isolated",
      text: "likes tea",
    });
    expect(caseDifferent.created).toBe(true);

    await expect(
      service.remember({
        botId: "bot-a",
        spaceId: null,
        scope: "isolated",
        text: "   ",
      }),
    ).rejects.toMatchObject({ code: "invalid_text" });

    const doc = await store.load(docKey({ botId: "bot-a", spaceId: null, scope: "isolated" }));
    expect(doc?.facts).toHaveLength(2);
  });

  test("archive removes a fact from recall and restore brings it back", async () => {
    const { store, service } = await fixture();
    const a = await service.remember({
      botId: "bot-a",
      spaceId: null,
      scope: "isolated",
      text: "Fact A",
    });
    await service.remember({
      botId: "bot-a",
      spaceId: null,
      scope: "isolated",
      text: "Fact B",
    });
    const archived = await service.archive({
      botId: "bot-a",
      spaceId: null,
      scope: "isolated",
      id: a.fact.id,
    });
    expect(archived?.archivedAt).toBeTypeOf("number");

    const afterArchive = await service.recall({
      asker: { botId: "bot-a", spaceId: null },
      budgetChars: 1000,
    });
    expect(afterArchive.facts.map((fact) => fact.text)).toEqual(["Fact B"]);

    const docs = await store.load(docKey({ botId: "bot-a", spaceId: null, scope: "isolated" }));
    expect(docs?.facts).toHaveLength(1);
    expect(docs?.archived).toHaveLength(1);

    const restored = await service.restore({
      botId: "bot-a",
      spaceId: null,
      scope: "isolated",
      id: a.fact.id,
    });
    expect(restored?.archivedAt).toBeUndefined();
    const afterRestore = await service.recall({
      asker: { botId: "bot-a", spaceId: null },
      budgetChars: 1000,
    });
    expect(afterRestore.facts.map((fact) => fact.text)).toEqual(["Fact B", "Fact A"]);
  });

  test("edit and forget update or remove facts", async () => {
    const { service } = await fixture();
    const first = await service.remember({
      botId: "bot-a",
      spaceId: null,
      scope: "isolated",
      text: "Likes tea",
    });
    const edited = await service.edit({
      botId: "bot-a",
      spaceId: null,
      scope: "isolated",
      id: first.fact.id,
      text: "  Likes green tea ",
    });
    expect(edited?.text).toBe("Likes green tea");
    expect(edited?.updatedAt).toBeGreaterThan(first.fact.updatedAt);

    const queried = await service.recall({
      asker: { botId: "bot-a", spaceId: null },
      query: "green",
      budgetChars: 1000,
    });
    expect(queried.facts.map((fact) => fact.text)).toEqual(["Likes green tea"]);

    expect(
      await service.forget({
        botId: "bot-a",
        spaceId: null,
        scope: "isolated",
        id: first.fact.id,
      }),
    ).toBe(true);
    expect(
      await service.forget({
        botId: "bot-a",
        spaceId: null,
        scope: "isolated",
        id: first.fact.id,
      }),
    ).toBe(false);

    const second = await service.remember({
      botId: "bot-a",
      spaceId: null,
      scope: "isolated",
      text: "Temporary note",
    });
    await service.archive({
      botId: "bot-a",
      spaceId: null,
      scope: "isolated",
      id: second.fact.id,
    });
    expect(
      await service.forget({
        botId: "bot-a",
        spaceId: null,
        scope: "isolated",
        id: second.fact.id,
      }),
    ).toBe(true);
  });

  test("recall merges isolated and shared docs, dedupes text and respects Space", async () => {
    const { service } = await fixture();
    await service.remember({
      botId: "bot-a",
      spaceId: null,
      scope: "isolated",
      text: "Favorite color blue",
    });
    await service.remember({
      botId: "bot-a",
      spaceId: "space-1",
      scope: "shared",
      text: "Shared launch Friday",
    });
    await service.remember({
      botId: "bot-b",
      spaceId: "space-1",
      scope: "shared",
      text: "Shared launch Friday",
    });
    await service.remember({
      botId: "bot-b",
      spaceId: "space-1",
      scope: "shared",
      text: "Other shared note",
    });
    await service.remember({
      botId: "bot-a",
      spaceId: "space-2",
      scope: "shared",
      text: "Other space secret",
    });

    const botB = await service.recall({
      asker: { botId: "bot-b", spaceId: "space-1" },
      budgetChars: 1000,
    });
    expect(botB.facts.map((fact) => fact.text)).toEqual([
      "Other shared note",
      "Shared launch Friday",
    ]);

    const botA = await service.recall({
      asker: { botId: "bot-a", spaceId: "space-1" },
      budgetChars: 1000,
    });
    expect(botA.facts.map((fact) => fact.text)).toEqual([
      "Other shared note",
      "Shared launch Friday",
      "Favorite color blue",
    ]);
    expect(botA.facts.map((fact) => fact.text)).not.toContain("Other space secret");
  });
});

describe("bot memory store", () => {
  test("roundtrips one validated JSON doc under a hashed filename", async () => {
    const { directory, store } = await fixture();
    const key = docKey({ botId: "bot-a", spaceId: null, scope: "isolated" });
    const original = memoryDoc({
      facts: [memoryFact("f1", "Active secret fact text", 10)],
      archived: [memoryFact("f2", "Archived secret fact text", 20, { archivedAt: 30 })],
    });
    await store.save(key, original);
    expect(await store.load(key)).toEqual(original);

    const files = await readdir(directory);
    expect(files).toHaveLength(1);
    expect(files[0]).toMatch(/^[0-9a-f]{64}\.json$/);
    expect(files[0]).not.toContain("bot-a");

    const summaries = await store.listSummary();
    expect(summaries).toEqual([
      {
        botId: "bot-a",
        spaceId: null,
        scope: "isolated",
        activeCount: 1,
        archivedCount: 1,
      },
    ]);
    expect(JSON.stringify(summaries)).not.toContain("secret fact text");

    await expect(store.save(key, { ...original, botId: "bot-b" })).rejects.toMatchObject({
      code: "key_mismatch",
    });
    await expect(
      store.save(key, {
        ...original,
        facts: [memoryFact("bad", "", 1)],
      } as unknown as MemoryDoc),
    ).rejects.toMatchObject({ code: "invalid_document" });

    await store.remove(key);
    expect(await store.load(key)).toBeNull();
    expect(await store.listSummary()).toEqual([]);
  });

  test("rejects invalid store keys and validates list metadata", async () => {
    const { store } = await fixture();
    await expect(store.load("")).rejects.toMatchObject({ code: "invalid_key" });
    const keyFor = (botId: string, spaceId: string | null, scope: MemoryScope) =>
      docKey({ botId, spaceId, scope });
    expect(keyFor("bot-a", "space-1", "shared")).toBe("bot-a:space:space-1");
    expect(keyFor("bot-a", null, "isolated")).toBe("bot-a:isolated");
  });
});
