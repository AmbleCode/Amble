import { describe, expect, it } from "vitest";
import { dropPlace, tileAt, tileSignal } from "./tile-model";

describe("a tile's dot", () => {
  const item = (reason: "approval" | "failed" | "working" | "idle", note?: string) => ({
    reason,
    ...(note ? { status: { bucket: null, note } } : {}),
  });

  it("is absent for a Bot at rest or with an unsent draft", () => {
    expect(tileSignal({ reason: "idle" })).toBeNull();
    expect(tileSignal({ reason: "draft" })).toBeNull();
  });

  it("puts what waits on the person before everything else", () => {
    const over = { budgetStop: null, cost: { amount: "1", overWarning: true } };
    expect(tileSignal(item("approval"), over)).toBe("approval");
    expect(tileSignal(item("failed"), over)).toBe("failed");
    expect(tileSignal(item("working"), over)).toBe("working");
    expect(tileSignal(item("idle"), over)).toBe("limit");
  });

  it("says a computer is offline, and that a chat finished unseen", () => {
    expect(tileSignal(item("idle", "Offline"))).toBe("offline");
    expect(tileSignal({ reason: "idle", status: { bucket: "attention" } })).toBe("done");
  });
});

describe("the tile under the Bot in hand", () => {
  const rects = [
    { id: "a", x: 0, y: 0, width: 80, height: 100 },
    { id: "b", x: 80, y: 0, width: 80, height: 100 },
  ];

  it("is the one holding the point", () => {
    expect(tileAt(rects, { x: 100, y: 50 }, "a")).toBe("b");
    expect(tileAt(rects, { x: 300, y: 50 }, "a")).toBeNull();
  });

  it("is never the Bot in hand itself", () => {
    expect(tileAt(rects, { x: 10, y: 10 }, "a")).toBeNull();
  });
});

describe("where a tile is let go on another", () => {
  const rect = { id: "b", x: 80, y: 0, width: 80, height: 100 };

  it("is beside it at the edges and on it in the middle", () => {
    expect([90, 120, 150].map((x) => dropPlace(rect, x))).toEqual(["before", "on", "after"]);
  });
});
