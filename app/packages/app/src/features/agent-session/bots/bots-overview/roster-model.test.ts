import { describe, expect, test } from "vitest";
import type { DotChat } from "../model";
import { botRowSummary, latestChatsByDot, moveRosterFocus } from "./roster-model";

const chat = (dotId: string, createdAt: number, id = `${dotId}-${createdAt}`) =>
  ({ id, dotId, createdAt, title: id }) as unknown as DotChat;

describe("latestChatsByDot and botRowSummary (moved from the retired grid)", () => {
  test("keeps the newest chat per Bot", () => {
    const latest = latestChatsByDot([chat("a", 1), chat("a", 5), chat("b", 2)]);
    expect(latest.get("a")?.createdAt).toBe(5);
    expect(latest.get("b")?.createdAt).toBe(2);
    expect(latest.has("c")).toBe(false);
  });
  test("row summary reads the draft from tasks and trims it", () => {
    const latest = latestChatsByDot([chat("a", 1)]);
    expect(botRowSummary("a", { a: "  hello " }, latest)).toEqual({
      draft: "hello",
      chat: chat("a", 1),
    });
    expect(botRowSummary("b", { b: "   " }, latest)).toEqual({ draft: null, chat: null });
  });
});

describe("moveRosterFocus", () => {
  test("moves in reading order and stops at the ends", () => {
    expect(moveRosterFocus("ArrowRight", 0, 3)).toBe(1);
    expect(moveRosterFocus("ArrowDown", 2, 3)).toBe(2);
    expect(moveRosterFocus("ArrowLeft", 0, 3)).toBe(0);
    expect(moveRosterFocus("ArrowUp", 2, 3)).toBe(1);
  });
  test("Home and End jump; other keys and empty lists do nothing", () => {
    expect(moveRosterFocus("Home", 2, 5)).toBe(0);
    expect(moveRosterFocus("End", 0, 5)).toBe(4);
    expect(moveRosterFocus("Enter", 0, 5)).toBeNull();
    expect(moveRosterFocus("End", 0, 0)).toBeNull();
  });
});
