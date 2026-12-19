// Adapted from Rakazo (elie222/rakazo), Apache-2.0. See NOTICE.
import { describe, expect, test } from "vitest";
import {
  availabilityForNewItem,
  chooseAllSpaces,
  filterAvailableInSpace,
  isAvailableInSpace,
  normalizeSpaceAvailability,
  reachesOtherSpaces,
  resolveSpaceDefault,
  toggleSpaceAvailability,
} from "./availability.js";

describe("space availability", () => {
  test("new items start available everywhere", () => {
    expect(availabilityForNewItem()).toEqual({ allSpaces: true, spaceIds: [] });
    expect(isAvailableInSpace(availabilityForNewItem(), "work")).toBe(true);
  });

  test("normalizes duplicate, padded and empty Space ids", () => {
    expect(normalizeSpaceAvailability({ spaceIds: [" work ", "work", "", "home"] })).toEqual({
      allSpaces: false,
      spaceIds: ["work", "home"],
    });
  });

  test("checks availability for all spaces and selected spaces only", () => {
    const narrowed = normalizeSpaceAvailability({ spaceIds: ["work"] });
    expect(isAvailableInSpace(narrowed, "work")).toBe(true);
    expect(isAvailableInSpace(narrowed, "home")).toBe(false);
    expect(isAvailableInSpace({ allSpaces: true, spaceIds: [] }, "home")).toBe(true);
  });

  test("toggling keeps at least one Space selected", () => {
    const narrowed = toggleSpaceAvailability(
      { allSpaces: true, spaceIds: ["work"] },
      "work",
      false,
    );
    expect(narrowed).toEqual({ allSpaces: true, spaceIds: ["work"] });
    const added = toggleSpaceAvailability(
      { allSpaces: false, spaceIds: ["work"] },
      "home",
      true,
    );
    expect(added).toEqual({ allSpaces: false, spaceIds: ["work", "home"] });
    expect(toggleSpaceAvailability(added, "home", false)).toEqual({
      allSpaces: false,
      spaceIds: ["work"],
    });
  });

  test("switching to all spaces keeps the prior selection for switching back", () => {
    const all = chooseAllSpaces({ allSpaces: false, spaceIds: ["work"] }, true);
    expect(all).toEqual({ allSpaces: true, spaceIds: ["work"] });
    expect(chooseAllSpaces(all, false)).toEqual({ allSpaces: false, spaceIds: ["work"] });
    expect(chooseAllSpaces({ allSpaces: true, spaceIds: [] }, false)).toEqual({
      allSpaces: true,
      spaceIds: [],
    });
  });

  test("filters items and reports whether narrowing reaches other spaces", () => {
    const items = [
      { id: "a", availability: { allSpaces: true, spaceIds: [] } },
      { id: "b", availability: { allSpaces: false, spaceIds: ["work"] } },
      { id: "c" },
    ];
    expect(filterAvailableInSpace(items, "home").map((item) => item.id)).toEqual(["a", "c"]);
    expect(
      reachesOtherSpaces({ allSpaces: false, spaceIds: ["work", "home"] }, ["work"]),
    ).toBe(true);
    expect(reachesOtherSpaces({ allSpaces: false, spaceIds: ["work"] }, ["work"])).toBe(false);
  });

  test("a per-space override replaces the account default only for that Space", () => {
    const defaults = { accountDefault: "ask" as const, overrides: { work: "auto" as const } };
    expect(resolveSpaceDefault(defaults, "work")).toEqual({ value: "auto", inherited: false });
    expect(resolveSpaceDefault(defaults, "home")).toEqual({ value: "ask", inherited: true });
  });
});
