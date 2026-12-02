import { describe, expect, it } from "vitest";
import { OFFERED_PETS, petChoiceId, petForChoice, petSlugOfChoice, searchPets } from "./petdex";
import catalog from "./commercial-pets.json";

describe("pet choice ids", () => {
  it("round-trips a slug and ignores built-in characters", () => {
    expect(petSlugOfChoice(petChoiceId("fox"))).toBe("fox");
    expect(petSlugOfChoice("creature-fox")).toBeNull();
    expect(petSlugOfChoice(undefined)).toBeNull();
    expect(petSlugOfChoice("pet:")).toBeNull();
  });
  it("fits the saved mascot field", () => {
    expect(petChoiceId("x".repeat(60)).length).toBeLessThanOrEqual(64);
  });
});

describe("the offered catalog", () => {
  it("lists only petdex sheets with a creator credit and a storable slug", () => {
    expect(OFFERED_PETS.length).toBeGreaterThan(100);
    for (const pet of OFFERED_PETS) {
      expect(pet.spritesheetUrl.startsWith("https://assets.petdex.dev/")).toBe(true);
      expect(pet.creator.length).toBeGreaterThan(0);
      expect(petChoiceId(pet.slug).length).toBeLessThanOrEqual(64);
    }
  });
  it("has unique slugs and drops nothing the generator wrote", () => {
    expect(new Set(OFFERED_PETS.map((pet) => pet.slug)).size).toBe(OFFERED_PETS.length);
    expect(OFFERED_PETS.length).toBe(catalog.pets.length);
  });
  it("never resolves a pet that is not on the list", () => {
    const first = OFFERED_PETS[0];
    expect(petForChoice(petChoiceId(first.slug))).toEqual(first);
    expect(petForChoice(petChoiceId("homelander"))).toBeNull();
    expect(petForChoice("creature-fox")).toBeNull();
    expect(petForChoice(undefined)).toBeNull();
  });
});

describe("searchPets", () => {
  const pets = [
    { slug: "fox", displayName: "Fox", creator: "ann", spritesheetUrl: "https://a" },
    { slug: "robot-cat", displayName: "Robot Cat", creator: "bo", spritesheetUrl: "https://b" },
  ];
  it("matches name, slug or creator, ignoring case", () => {
    expect(searchPets(pets, "ROBOT").map((p) => p.slug)).toEqual(["robot-cat"]);
    expect(searchPets(pets, "ann").map((p) => p.slug)).toEqual(["fox"]);
    expect(searchPets(pets, "  ")).toHaveLength(2);
  });
});
