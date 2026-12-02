import { describe, expect, it } from "vitest";
import { createRoomReplyBudget } from "./room-budget.js";

describe("room reply budget", () => {
  it("allows ordinary traffic and refuses a burst", () => {
    const budget = createRoomReplyBudget();
    for (let index = 0; index < 19; index += 1) {
      expect(budget.admits("room")).toBe(true);
      budget.record("room");
    }
    expect(budget.admits("room")).toBe(true);
    budget.record("room");
    expect(budget.admits("room")).toBe(false);
  });

  it("holds the room for five minutes after the budget is spent", () => {
    let at = 0;
    const budget = createRoomReplyBudget({ now: () => at });
    for (let index = 0; index < 20; index += 1) budget.record("room");
    expect(budget.admits("room")).toBe(false);
    at = 299_999;
    expect(budget.admits("room")).toBe(false);
    at = 300_001;
    expect(budget.admits("room")).toBe(true);
  });

  it("counts each room separately and forgets outside the window", () => {
    let at = 0;
    const budget = createRoomReplyBudget({ now: () => at });
    for (let index = 0; index < 20; index += 1) budget.record("one");
    expect(budget.admits("one")).toBe(false);
    expect(budget.admits("two")).toBe(true);
    for (let index = 0; index < 5; index += 1) budget.record("two");
    at = 60_001;
    expect(budget.admits("two")).toBe(true);
  });
});
