import { describe, expect, it } from "vitest";
import { SWITCH_LOOP_LIMIT, SWITCH_LOOP_WINDOW_MS, SwitchLoopGuard } from "./switch-loop-guard.js";

const MINUTE = 60_000;

function harness() {
  let now = 1_000_000;
  const guard = new SwitchLoopGuard(() => now);
  const move = (from: string, to: string, agent = "chat") => {
    const blocked = guard.blockedUntil(agent, from, to);
    if (blocked === null) guard.record(agent, from, to);
    return blocked === null;
  };
  return { guard, move, advance: (ms: number) => (now += ms), now: () => now };
}

describe("SwitchLoopGuard", () => {
  it("stops after four account changes in ten minutes", () => {
    expect([SWITCH_LOOP_LIMIT, SWITCH_LOOP_WINDOW_MS]).toEqual([4, 10 * MINUTE]);
    const { move } = harness();
    expect([move("a", "b"), move("b", "c"), move("c", "a"), move("a", "b")]).toEqual([
      true,
      true,
      true,
      true,
    ]);
    expect(move("b", "c")).toBe(false);
    expect(move("b", "a")).toBe(false);
  });

  it("lets a long list finish its first pass, then refuses to go around again", () => {
    const { move } = harness();
    const ids = ["a", "b", "c", "d", "e", "f", "g"];
    for (let index = 1; index < ids.length; index += 1)
      expect(move(ids[index - 1], ids[index])).toBe(true);
    expect(move("g", "a")).toBe(false);
  });

  it("says when the next change is allowed and allows it then", () => {
    const { guard, move, advance, now } = harness();
    const start = now();
    move("a", "b");
    advance(MINUTE);
    move("b", "c");
    move("c", "a");
    move("a", "b");
    expect(guard.blockedUntil("chat", "b", "c")).toBe(start + SWITCH_LOOP_WINDOW_MS);
    advance(9 * MINUTE);
    expect(move("b", "c")).toBe(true);
  });

  it("does not count a move that stays on the same account", () => {
    const { guard, move } = harness();
    for (let index = 0; index < 5; index += 1) expect(move("a", "a")).toBe(true);
    expect(guard.recentChanges("chat")).toBe(0);
    move("a", "b");
    move("b", "a");
    move("a", "b");
    move("b", "a");
    expect(move("a", "a")).toBe(true);
  });

  it("counts each chat on its own", () => {
    const { move } = harness();
    move("a", "b");
    move("b", "a");
    move("a", "b");
    move("b", "a");
    expect(move("a", "b")).toBe(false);
    expect(move("a", "b", "other")).toBe(true);
  });

  it("starts over after a completed reply", () => {
    const { guard, move } = harness();
    for (let index = 0; index < 4; index += 1) move("a", "b");
    guard.clear("chat");
    expect(move("a", "b")).toBe(true);
  });

  it("remembers each limited account's latest report while it still matters", () => {
    const { guard, advance, now } = harness();
    guard.noteLimit("chat", "a", { reason: "usage", resetsAt: now() + MINUTE });
    guard.noteLimit("chat", "a", { reason: "usage", resetsAt: now() + 2 * MINUTE });
    guard.noteLimit("chat", "b", { reason: "rate" });
    expect([...guard.limits("chat")]).toEqual([
      ["a", { reason: "usage", resetsAt: 1_000_000 + 2 * MINUTE }],
      ["b", { reason: "rate" }],
    ]);
    advance(SWITCH_LOOP_WINDOW_MS + 1);
    // A reset still ahead is what the chat is waiting for, however old the report.
    expect([...guard.limits("chat")]).toEqual([]);
    guard.noteLimit("chat", "c", { reason: "usage", resetsAt: now() + 60 * MINUTE });
    advance(30 * MINUTE);
    expect([...guard.limits("chat")].map(([id]) => id)).toEqual(["c"]);
  });
});
