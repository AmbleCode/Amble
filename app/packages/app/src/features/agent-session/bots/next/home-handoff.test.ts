import { afterEach, describe, expect, it } from "vitest";
import { HOME_HANDOFF_MS, handHomeMessage, peekHomeMessage, takeHomeMessage } from "./home-handoff";

afterEach(() => {
  // Leave nothing held for the next case.
  takeHomeMessage("writer", Number.MAX_SAFE_INTEGER);
});

describe("Home's message on its way to a Bot's composer", () => {
  it("is taken once, by the Bot it was written for", () => {
    handHomeMessage("writer", "Draft the launch note", 1_000);
    // Looking at it leaves it held.
    expect(peekHomeMessage(1_000)).toEqual({ dotId: "writer", text: "Draft the launch note" });
    expect(peekHomeMessage(1_000)).not.toBeNull();
    expect(takeHomeMessage("scout", 1_001)).toBeNull();
    expect(takeHomeMessage("writer", 1_002)).toBe("Draft the launch note");
    expect(takeHomeMessage("writer", 1_003)).toBeNull();
  });

  it("replaces the message held before", () => {
    handHomeMessage("writer", "first", 1_000);
    handHomeMessage("scout", "second", 1_001);
    expect(takeHomeMessage("writer", 1_002)).toBeNull();
    expect(takeHomeMessage("scout", 1_003)).toBe("second");
  });

  it("is dropped once it is old", () => {
    handHomeMessage("writer", "late", 1_000);
    expect(peekHomeMessage(1_000 + HOME_HANDOFF_MS + 1)).toBeNull();
    expect(takeHomeMessage("writer", 1_000 + HOME_HANDOFF_MS + 1)).toBeNull();
    expect(takeHomeMessage("writer", 1_000)).toBeNull();
  });
});
