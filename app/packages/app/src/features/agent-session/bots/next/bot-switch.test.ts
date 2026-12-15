import { describe, expect, it } from "vitest";
import { boardEntries } from "../board-list-model";
import { emptyDotsData, type Dot, type DotsData } from "../model";
import { botAtStep, botSwitchOrder } from "./bot-switch";

const dot = (id: string): Dot => ({ id, name: id, instructions: "", spaceId: null });

function device(patch: Partial<DotsData> = {}): DotsData {
  return {
    ...emptyDotsData(),
    dots: ["writer", "scout", "editor"].map(dot),
    ...patch,
  };
}

const orderOf = (data: DotsData, options: Parameters<typeof boardEntries>[1] = {}) =>
  botSwitchOrder(boardEntries(data, { team: true, ...options }));

describe("the order Bot switching follows", () => {
  it("is the list's: the saved order, pins first, hidden Bots left out", () => {
    const data = device({ messageOrder: ["bot:editor", "bot:writer", "bot:scout"] });
    const saved = boardEntries(data).map((entry) => entry.id);
    expect(orderOf(data)).toEqual(saved);
    expect(orderOf(data, { pinned: new Set(["scout"]) })[0]).toBe("scout");
    expect(orderOf(data, { hidden: new Set(["writer"]) })).not.toContain("writer");
  });

  it("counts a team's members where they are listed, once each, and not the team itself", () => {
    const data = device({
      projects: [
        { id: "launch", name: "Launch", spaceId: null, dotIds: ["scout", "editor"] },
        { id: "ops", name: "Ops", spaceId: null, dotIds: ["scout"] },
      ],
    });
    const order = orderOf(data);
    expect(order).not.toContain("launch");
    expect(order).not.toContain("ops");
    expect(order.toSorted()).toEqual(["editor", "scout", "writer"]);
    expect(order.indexOf("scout")).toBeLessThan(order.indexOf("editor"));
  });
});

describe("where a switching shortcut goes", () => {
  const order = ["writer", "scout", "editor"];

  it("steps to the next and previous Bot and wraps at either end", () => {
    expect(botAtStep(order, "writer", { delta: 1 })).toBe("scout");
    expect(botAtStep(order, "editor", { delta: 1 })).toBe("writer");
    expect(botAtStep(order, "scout", { delta: -1 })).toBe("writer");
    expect(botAtStep(order, "writer", { delta: -1 })).toBe("editor");
  });

  it("starts at an end when no listed Bot is shown", () => {
    for (const current of [null, "team-coordinator"]) {
      expect(botAtStep(order, current, { delta: 1 })).toBe("writer");
      expect(botAtStep(order, current, { delta: -1 })).toBe("editor");
    }
  });

  it("goes to a 1-based position, and nowhere past the last", () => {
    expect(botAtStep(order, "writer", { position: 1 })).toBe("writer");
    expect(botAtStep(order, "writer", { position: 3 })).toBe("editor");
    expect(botAtStep(order, "writer", { position: 4 })).toBeNull();
  });

  it("does nothing with no Bots", () => {
    expect(botAtStep([], null, { delta: 1 })).toBeNull();
    expect(botAtStep([], null, { delta: -1 })).toBeNull();
    expect(botAtStep([], null, { position: 1 })).toBeNull();
  });
});
