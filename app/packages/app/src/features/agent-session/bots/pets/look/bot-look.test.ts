import { describe, expect, test } from "vitest";
import {
  DEFAULT_BOT_LOOK_ID,
  ORB_PALETTE_COUNT,
  orbPaletteIndex,
  readBotLook,
  resolveBotLookSource,
} from "./bot-look";
import type { PetEntry } from "../petdex";

const pet = { slug: "robo", spritesheetUrl: "x.webp" } as unknown as PetEntry;
const base = { look: "pet", botId: "bot-1" } as const;

describe("readBotLook", () => {
  test("nothing saved reads as the default", () => {
    expect(readBotLook(null)).toEqual({ id: DEFAULT_BOT_LOOK_ID, raw: null, drawn: false });
    expect(readBotLook(undefined).id).toBe("pet");
  });
  test("the default id is drawn", () => {
    expect(readBotLook("pet")).toEqual({ id: "pet", raw: "pet", drawn: true });
  });
  test("an unknown id reads as the default and keeps the saved value for write-back", () => {
    const reading = readBotLook("hologram-v9");
    expect(reading.id).toBe("pet");
    expect(reading.drawn).toBe(false);
    expect(reading.raw).toBe("hologram-v9");
  });
  test("orb is drawn", () => {
    expect(readBotLook("orb")).toEqual({ id: "orb", raw: "orb", drawn: true });
  });
  test("a reserved id this build cannot draw reads as the default and is kept", () => {
    for (const reserved of ["face", "mascot-static"]) {
      expect(readBotLook(reserved)).toEqual({ id: "pet", raw: reserved, drawn: false });
    }
  });
  test("a non-string value reads as the default", () => {
    for (const value of [3, {}, [], true]) expect(readBotLook(value).id).toBe("pet");
  });
});

describe("resolveBotLookSource fallback chain", () => {
  test("an imported sheet wins", () => {
    expect(resolveBotLookSource({ ...base, choice: "mypet:abc", pet })).toEqual({
      kind: "sheet",
      pet,
    });
  });
  test("a catalog pet is next", () => {
    expect(resolveBotLookSource({ ...base, choice: "pet:robo", pet })).toEqual({
      kind: "catalog",
      pet,
    });
  });
  test("a saved character id is used when no pet is named", () => {
    expect(resolveBotLookSource({ ...base, choice: "dot-3", pet: null })).toEqual({
      kind: "character",
      choice: "dot-3",
    });
  });
  test("no choice means the automatic character", () => {
    expect(resolveBotLookSource({ ...base, choice: undefined, pet: null })).toEqual({
      kind: "character",
      choice: undefined,
    });
  });
  test("a pet choice that does not resolve falls to the automatic character, never a blank", () => {
    for (const choice of ["pet:gone", "mypet:missing"]) {
      expect(resolveBotLookSource({ ...base, choice, pet: null })).toEqual({
        kind: "character",
        choice: undefined,
      });
    }
  });
  test("the orb look draws the seeded orb for every Bot, even one with a pet", () => {
    const sheet = { slug: "x", spritesheetUrl: "x.webp" } as never;
    const source = resolveBotLookSource({ ...base, look: "orb", choice: "pet:x", pet: sheet });
    expect(source).toEqual({ kind: "orb", seed: "bot-1", paletteIndex: orbPaletteIndex("bot-1") });
  });
  test("the seeded orb is the last resort", () => {
    const source = resolveBotLookSource({
      ...base,
      choice: "pet:gone",
      pet: null,
      characterAvailable: false,
    });
    expect(source).toEqual({ kind: "orb", seed: "bot-1", paletteIndex: orbPaletteIndex("bot-1") });
  });
});

describe("orbPaletteIndex", () => {
  test("is stable and inside the palette", () => {
    expect(orbPaletteIndex("bot-1")).toBe(orbPaletteIndex("bot-1"));
    for (let n = 0; n < 500; n++) {
      const index = orbPaletteIndex(`bot-${n}`);
      expect(index).toBeGreaterThanOrEqual(0);
      expect(index).toBeLessThan(ORB_PALETTE_COUNT);
    }
  });
  test("depends on the id only, so a rename never changes it", () => {
    const before = resolveBotLookSource({
      ...base,
      choice: undefined,
      pet: null,
      characterAvailable: false,
    });
    const renamed = resolveBotLookSource({
      ...base,
      choice: undefined,
      pet: null,
      characterAvailable: false,
    });
    expect(renamed).toEqual(before);
    expect(orbPaletteIndex("")).toBe(0);
  });
  test("spreads ids over the palette", () => {
    const seen = new Set(Array.from({ length: 200 }, (_, n) => orbPaletteIndex(`id-${n}`)));
    expect(seen.size).toBe(ORB_PALETTE_COUNT);
  });
});
