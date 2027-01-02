import { describe, expect, test } from "vitest";
import { ReplyHolds, UNCHECKED_NOTE, type HeldItem, type ReplyVerdict } from "./reply-hold.js";

const say = (text: string): HeldItem => ({
  item: { type: "assistant_message", text },
  provider: "claude",
  turnId: "t",
});
const ask = (text: string, clientMessageId?: string): HeldItem => ({
  item: { type: "user_message", text, ...(clientMessageId ? { clientMessageId } : {}) },
  provider: "claude",
});

function holding(verdict: ReplyVerdict, seen: string[] = []) {
  const holds = new ReplyHolds();
  holds.begin("a", "look:1", {
    check: async (text) => {
      seen.push(text);
      return verdict;
    },
  });
  expect(holds.take("a", ask("[PROACTIVE LOOK]", "look:1"))).toBeNull();
  expect(holds.take("a", say("Rovers "))).toEqual({ held: true });
  expect(holds.take("a", say("won."))).toEqual({ held: true });
  return holds;
}
const shown = (items: HeldItem[]) =>
  items.map(({ item }) => {
    if (item.type === "assistant_message") return item.text;
    return item.type === "notification" ? item.message : item.type;
  });

describe("reply hold", () => {
  test("a passed reply is recorded as written", async () => {
    const seen: string[] = [];
    const holds = holding({ status: "pass" }, seen);
    expect(shown(await holds.settle("a", { canceled: false }))).toEqual(["Rovers ", "won."]);
    expect(seen).toEqual(["Rovers won."]);
    expect(holds.take("a", say("next turn"))).toBeNull();
  });

  test("a held reply becomes a notice with the reason, so nothing counts as a reply", async () => {
    const items = await holding({ status: "held", reason: "Muted." }).settle("a", {
      canceled: false,
    });
    expect(items.map(({ item }) => item.type)).toEqual(["notification"]);
    expect(shown(items)).toEqual(["Held message. Muted.\nRovers won."]);
  });

  test("an unchecked reply is shown and marked", async () => {
    const items = await holding({ status: "unchecked" }).settle("a", { canceled: false });
    expect(shown(items)).toEqual(["Rovers ", "won.", UNCHECKED_NOTE]);
  });

  test("someone writing into the turn gets the reply unchecked and at once", async () => {
    const seen: string[] = [];
    const holds = holding({ status: "held", reason: "x" }, seen);
    expect(holds.take("a", ask("<amble-system>note</amble-system>"))).toBeNull();
    const joined = holds.take("a", ask("what happened?"));
    expect(joined && !joined.held && shown(joined.released)).toEqual(["Rovers ", "won."]);
    expect(await holds.settle("a", { canceled: false })).toEqual([]);
    expect(seen).toEqual([]);
  });

  test("a stopped turn and shutdown never lose the words", async () => {
    const holds = holding({ status: "held", reason: "x" });
    expect(shown(await holds.settle("a", { canceled: true }))).toEqual(["Rovers ", "won."]);
    const other = holding({ status: "pass" });
    expect(other.drain().map(([agentId, items]) => [agentId, shown(items)])).toEqual([
      ["a", ["Rovers ", "won."]],
    ]);
  });
});
