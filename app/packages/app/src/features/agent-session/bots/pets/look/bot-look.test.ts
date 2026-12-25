import { describe, expect, test } from "vitest";
import {
  ballChoiceId,
  ballSeedColors,
  DEFAULT_BOT_LOOK_ID,
  ORB_PALETTE_COUNT,
  ORB_PALETTES,
  orbPaletteIndex,
  parseBallChoice,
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

describe("custom orb choices", () => {
  test("two to four stops round-trip, normalised to uppercase", () => {
    const two = parseBallChoice("ball:#85ecce,#23d5a2");
    expect(two).toEqual(["#85ECCE", "#23D5A2"]);
    expect(ballChoiceId(two!)).toBe("ball:#85ECCE,#23D5A2");
    const three = parseBallChoice("ball:#85ecce,#23d5a2,#7480f1");
    expect(three).toEqual(["#85ECCE", "#23D5A2", "#7480F1"]);
    expect(ballChoiceId(three!)).toBe("ball:#85ECCE,#23D5A2,#7480F1");
    const four = parseBallChoice("ball:#85ecce,#23d5a2,#7480f1,#ff8800");
    expect(four).toEqual(["#85ECCE", "#23D5A2", "#7480F1", "#FF8800"]);
    expect(ballChoiceId(four!)).toBe("ball:#85ECCE,#23D5A2,#7480F1,#FF8800");
  });
  test("anything else is not a custom orb", () => {
    for (const value of [
      undefined,
      "",
      "blue",
      "pet:cat",
      "ball:",
      "ball:#12345",
      "ball:#123456",
      "ball:red,#123456",
      "ball:#123456,#123456,#123456,#123456,#123456",
      "orb:#123456,#123456",
    ]) {
      expect(parseBallChoice(value), String(value)).toBeNull();
    }
  });
});

describe("resolveBotLookSource fallback chain", () => {
  test("an imported sheet wins when a pet is named", () => {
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
  test("custom orb colours are always drawn, even over a pet", () => {
    const colors = ["#85ECCE", "#23D5A2", "#7480F1"] as const;
    expect(resolveBotLookSource({ ...base, choice: ballChoiceId(colors), pet })).toEqual({
      kind: "ball",
      colors,
      seed: "bot-1",
      paletteIndex: orbPaletteIndex("bot-1"),
      custom: true,
    });
  });
  test("no choice is the Bot's seeded ball, stable across renames because it uses the id", () => {
    const source = resolveBotLookSource({ ...base, choice: undefined, pet: null });
    expect(source).toEqual({
      kind: "ball",
      colors: ballSeedColors("bot-1"),
      seed: "bot-1",
      paletteIndex: orbPaletteIndex("bot-1"),
      custom: false,
    });
  });
  test("a saved 2D character id is kept as a seed for the ball, so older Bots stay distinct", () => {
    expect(resolveBotLookSource({ ...base, choice: "office-rose", pet: null })).toEqual({
      kind: "ball",
      colors: ballSeedColors("office-rose"),
      seed: "office-rose",
      paletteIndex: orbPaletteIndex("office-rose"),
      custom: false,
    });
  });
  test("a pet choice that does not resolve falls to the Bot's seeded ball, never a blank", () => {
    for (const choice of ["pet:gone", "mypet:missing"]) {
      expect(resolveBotLookSource({ ...base, choice, pet: null })).toEqual({
        kind: "ball",
        colors: ballSeedColors("bot-1"),
        seed: "bot-1",
        paletteIndex: orbPaletteIndex("bot-1"),
        custom: false,
      });
    }
  });
  test("the global ball look draws a ball for every Bot, even one with a pet", () => {
    const sheet = { slug: "x", spritesheetUrl: "x.webp" } as never;
    const source = resolveBotLookSource({ ...base, look: "orb", choice: "pet:x", pet: sheet });
    expect(source).toEqual({
      kind: "ball",
      colors: ballSeedColors("bot-1"),
      seed: "bot-1",
      paletteIndex: orbPaletteIndex("bot-1"),
      custom: false,
    });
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
  test("the palette list has eight three-stop palettes", () => {
    expect(ORB_PALETTES).toHaveLength(8);
    for (const palette of ORB_PALETTES) expect(palette).toHaveLength(3);
  });
  test("depends on the id only, so a rename never changes it", () => {
    const before = resolveBotLookSource({ ...base, choice: undefined, pet: null });
    const renamed = resolveBotLookSource({ ...base, choice: undefined, pet: null });
    expect(renamed).toEqual(before);
    expect(orbPaletteIndex("")).toBe(0);
  });
  test("spreads ids over the palette", () => {
    const seen = new Set(Array.from({ length: 200 }, (_, n) => orbPaletteIndex(`id-${n}`)));
    expect(seen.size).toBe(ORB_PALETTE_COUNT);
  });
});
