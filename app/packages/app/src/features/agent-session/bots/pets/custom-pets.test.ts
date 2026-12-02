import { describe, expect, it, vi } from "vitest";
import {
  checkSheetDimensions,
  checkSheetFile,
  cleanName,
  customChoiceId,
  customIdOfChoice,
  MAX_NAME_LENGTH,
  MAX_SHEET_BYTES,
  nameFromFile,
  newCustomId,
  toEntry,
  uniqueBySlug,
} from "./custom-pets";
import { createCustomPetsStore, type CustomPetsDependencies } from "./custom-pets-store";
import type { CustomPetStorage, StoredCustomPet } from "./custom-pet-storage";

describe("choice ids", () => {
  it("round-trips an id and ignores catalog and built-in choices", () => {
    expect(customIdOfChoice(customChoiceId("abc-123"))).toBe("abc-123");
    expect(customIdOfChoice("pet:fox")).toBeNull();
    expect(customIdOfChoice("creature-fox")).toBeNull();
    expect(customIdOfChoice("mypet:")).toBeNull();
    expect(customIdOfChoice(undefined)).toBeNull();
  });
  it("fits the saved mascot field", () => {
    expect(customChoiceId(newCustomId()).length).toBeLessThanOrEqual(64);
  });
  it("makes safe ids", () => {
    expect(newCustomId(() => "a/b c.d-e<script>")).toBe("abcd-escript");
    expect(newCustomId(() => "x".repeat(100)).length).toBe(36);
  });
});

describe("file checks", () => {
  it("accepts WebP and PNG within the size limit", () => {
    expect(checkSheetFile({ type: "image/webp", size: 1000 })).toBeNull();
    expect(checkSheetFile({ type: "image/png", size: MAX_SHEET_BYTES })).toBeNull();
  });
  it("refuses other types, empty files and oversize files", () => {
    expect(checkSheetFile({ type: "image/jpeg", size: 1000 })).toBe("type");
    expect(checkSheetFile({ type: "image/svg+xml", size: 1000 })).toBe("type");
    expect(checkSheetFile({ type: "text/html", size: 1000 })).toBe("type");
    expect(checkSheetFile({ type: "image/png", size: 0 })).toBe("unreadable");
    expect(checkSheetFile({ type: "image/png", size: MAX_SHEET_BYTES + 1 })).toBe("too-large");
  });
});

describe("sheet dimensions", () => {
  it("accepts both petdex layouts, with a few pixels of export slack", () => {
    expect(checkSheetDimensions(1536, 1872)).toBeNull();
    expect(checkSheetDimensions(1728, 1664)).toBeNull();
    expect(checkSheetDimensions(1538, 1870)).toBeNull();
  });
  it("refuses anything else", () => {
    expect(checkSheetDimensions(1536, 1664)).toBe("grid");
    expect(checkSheetDimensions(512, 512)).toBe("grid");
    expect(checkSheetDimensions(3072, 3744)).toBe("grid");
    expect(checkSheetDimensions(Number.NaN, 100)).toBe("unreadable");
  });
});

describe("names", () => {
  it("makes a name from the file name", () => {
    expect(nameFromFile("robot_cat-v2.webp")).toBe("robot cat v2");
    expect(nameFromFile("  spaced   out .png")).toBe("spaced out");
    expect(nameFromFile("noext")).toBe("noext");
    expect(nameFromFile("x".repeat(200) + ".png").length).toBe(MAX_NAME_LENGTH);
  });
  it("strips control characters and collapses whitespace", () => {
    expect(cleanName("  a\u0000b\tc\u007f  d ")).toBe("ab c d");
    expect(cleanName("\u0001\u0002")).toBe("");
  });
  it("shows an imported pet as the person's own", () => {
    const entry = toEntry(
      { id: "id1", name: "Mine", createdAt: 1, width: 1536, height: 1872, bytes: 10 },
      "blob:x",
    );
    expect(entry).toMatchObject({ slug: "id1", displayName: "Mine", creator: "You", custom: true });
  });
});

function fakeDeps(overrides: Partial<CustomPetsDependencies> = {}) {
  const rows = new Map<string, StoredCustomPet>();
  let counter = 0;
  const storage: CustomPetStorage = {
    list: vi.fn(async () => [...rows.values()]),
    put: vi.fn(async (entry) => void rows.set(entry.record.id, entry)),
    remove: vi.fn(async (id) => void rows.delete(id)),
  };
  const deps: CustomPetsDependencies = {
    storage,
    readSize: vi.fn(async () => ({ width: 1536, height: 1872 })),
    createUrl: vi.fn((blob: Blob) => `blob:${(blob as File).name ?? "x"}`),
    revokeUrl: vi.fn(),
    newId: () => `pet-${(counter += 1)}`,
    now: () => counter,
    ...overrides,
  };
  return { deps, rows, storage };
}
const file = (name = "fox.png", type = "image/png", size = 2000) =>
  new File([new Uint8Array(size)], name, { type });

describe("the imported-pets store", () => {
  it("imports a valid sheet, stores it, and offers it straight away", async () => {
    const { deps, rows } = fakeDeps();
    const store = createCustomPetsStore(deps);
    const result = await store.getState().importSheet({ file: file(), name: "Fox" });
    expect(result).toEqual({ ok: true, id: "pet-1", choice: "mypet:pet-1" });
    expect(rows.get("pet-1")?.record).toMatchObject({ name: "Fox", width: 1536, height: 1872 });
    expect(store.getState().pets).toHaveLength(1);
    expect(store.getState().urls["pet-1"]).toBe("blob:fox.png");
  });
  it.each([
    ["a wrong type", file("a.jpg", "image/jpeg"), "Fox", "type"],
    ["a name that is only control characters", file(), "\u0001", "name"],
  ])("refuses %s without touching storage", async (_label, f, name, problem) => {
    const { deps, storage } = fakeDeps();
    const store = createCustomPetsStore(deps);
    expect(await store.getState().importSheet({ file: f, name })).toEqual({ ok: false, problem });
    expect(storage.put).not.toHaveBeenCalled();
  });
  it("refuses an unreadable image and a wrongly laid out one", async () => {
    const unreadable = fakeDeps({ readSize: vi.fn(async () => null) });
    const a = createCustomPetsStore(unreadable.deps);
    expect(await a.getState().importSheet({ file: file(), name: "x" })).toEqual({
      ok: false,
      problem: "unreadable",
    });
    const wrong = fakeDeps({ readSize: vi.fn(async () => ({ width: 100, height: 100 })) });
    const b = createCustomPetsStore(wrong.deps);
    expect(await b.getState().importSheet({ file: file(), name: "x" })).toEqual({
      ok: false,
      problem: "grid",
    });
    expect(wrong.storage.put).not.toHaveBeenCalled();
  });
  it("reports a storage failure and keeps nothing", async () => {
    const { deps } = fakeDeps();
    deps.storage.put = vi.fn(async () => {
      throw new Error("quota");
    });
    const store = createCustomPetsStore(deps);
    expect(await store.getState().importSheet({ file: file(), name: "x" })).toEqual({
      ok: false,
      problem: "storage",
    });
    expect(store.getState().pets).toHaveLength(0);
  });
  it("stops at the limit", async () => {
    const { deps } = fakeDeps();
    const store = createCustomPetsStore(deps);
    for (let i = 0; i < 40; i += 1) {
      expect((await store.getState().importSheet({ file: file(), name: `p${i}` })).ok).toBe(true);
    }
    expect(await store.getState().importSheet({ file: file(), name: "one more" })).toEqual({
      ok: false,
      problem: "limit",
    });
  });
  it("loads what was stored before, in the order it was added, once", async () => {
    const { deps, storage } = fakeDeps();
    const first = createCustomPetsStore(deps);
    await first.getState().importSheet({ file: file("a.png"), name: "A" });
    await first.getState().importSheet({ file: file("b.png"), name: "B" });
    const second = createCustomPetsStore(deps);
    await Promise.all([second.getState().load(), second.getState().load()]);
    expect(storage.list).toHaveBeenCalledTimes(1);
    expect(second.getState().pets.map((pet) => pet.name)).toEqual(["A", "B"]);
    expect(Object.keys(second.getState().urls)).toHaveLength(2);
    expect(second.getState().loaded).toBe(true);
  });
  it("treats unavailable storage as having no imported pets", async () => {
    const { deps } = fakeDeps();
    deps.storage.list = vi.fn(async () => {
      throw new Error("blocked");
    });
    const store = createCustomPetsStore(deps);
    await store.getState().load();
    expect(store.getState()).toMatchObject({ pets: [], loaded: true });
  });
  it("removes a pet from storage and frees its sheet", async () => {
    const { deps, rows } = fakeDeps();
    const store = createCustomPetsStore(deps);
    await store.getState().importSheet({ file: file("a.png"), name: "A" });
    await store.getState().remove("pet-1");
    expect(rows.size).toBe(0);
    expect(store.getState().pets).toHaveLength(0);
    expect(deps.revokeUrl).toHaveBeenCalledWith("blob:a.png");
  });
  it("keeps a pet when storage cannot delete it", async () => {
    const { deps } = fakeDeps();
    const store = createCustomPetsStore(deps);
    await store.getState().importSheet({ file: file("a.png"), name: "A" });
    deps.storage.remove = vi.fn(async () => {
      throw new Error("blocked");
    });
    await store.getState().remove("pet-1");
    expect(store.getState().pets).toHaveLength(1);
    expect(deps.revokeUrl).not.toHaveBeenCalled();
  });
});

describe("replacing a sheet with a rebuilt one", () => {
  it("keeps the id and name, swaps the image and releases the old one", async () => {
    const { deps, rows } = fakeDeps();
    const store = createCustomPetsStore(deps);
    await store.getState().importSheet({ file: file("old.png"), name: "Fox" });
    const result = await store.getState().replaceSheet("pet-1", file("new.png", "image/png", 3000));
    expect(result.ok).toBe(true);
    expect(rows.get("pet-1")?.record).toMatchObject({ id: "pet-1", name: "Fox", bytes: 3000 });
    expect(store.getState().urls["pet-1"]).toBe("blob:new.png");
    expect(deps.revokeUrl).toHaveBeenCalledWith("blob:old.png");
    expect(store.getState().pets).toHaveLength(1);
  });
  it("leaves the original alone when the rebuilt sheet is refused", async () => {
    const { deps, rows } = fakeDeps();
    const store = createCustomPetsStore(deps);
    await store.getState().importSheet({ file: file("old.png"), name: "Fox" });
    const bad = await store.getState().replaceSheet("pet-1", file("x.jpg", "image/jpeg"));
    expect(bad).toEqual({ ok: false, problem: "type" });
    expect(rows.get("pet-1")?.blob).toMatchObject({ name: "old.png" });
    expect(store.getState().urls["pet-1"]).toBe("blob:old.png");
    expect(await store.getState().replaceSheet("missing", file())).toMatchObject({ ok: false });
  });
});

describe("uniqueBySlug", () => {
  it("keeps the first entry for a repeated pet id", () => {
    const record = (id: string, name: string, createdAt: number) => ({
      id,
      name,
      createdAt,
      width: 1,
      height: 1,
      bytes: 1,
    });
    const first = toEntry(record("rimuru-human", "A", 1), "u1");
    const again = toEntry(record("rimuru-human", "B", 2), "u2");
    const other = toEntry(record("other", "C", 3), "u3");
    expect(uniqueBySlug([first, again, other])).toEqual([first, other]);
  });
});
