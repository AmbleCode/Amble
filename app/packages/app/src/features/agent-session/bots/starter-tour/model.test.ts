import { describe, expect, test } from "vitest";
import { STARTER_SUGGESTIONS, showStarterTour } from "./model";

describe("starter tour", () => {
  test("is offered to a Bot with no conversation and stays away once it has one", () => {
    expect(showStarterTour([], "writer")).toBe(true);
    expect(showStarterTour([{ dotId: "other" }], "writer")).toBe(true);
    expect(showStarterTour([{ dotId: "writer" }], "writer")).toBe(false);
  });

  test("starters are distinct, non-empty requests that never ask to change anything silently", () => {
    const ids = STARTER_SUGGESTIONS.map((suggestion) => suggestion.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const suggestion of STARTER_SUGGESTIONS) {
      expect(suggestion.title.trim()).not.toBe("");
      expect(suggestion.message.trim().length).toBeGreaterThan(20);
    }
    // The browser and app starters say not to change anything.
    expect(STARTER_SUGGESTIONS.find((s) => s.id === "browser")?.message).toMatch(
      /Don't sign in or change anything/,
    );
    expect(STARTER_SUGGESTIONS.find((s) => s.id === "app")?.message).toMatch(
      /Don't mark anything as read or change anything/,
    );
  });
});
