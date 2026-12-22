import { describe, expect, it } from "vitest";
import type { Dot, DotChat } from "../model";
import { limitStops } from "./limit-stops-model";
import type { BotBudgetStop, BotRowFacts } from "./row-facts-model";

const bot = (id: string) => ({ id, name: id }) as Dot;
const chat = (dotId: string) => ({ dotId, draftId: dotId }) as DotChat;
const facts = (stop: BotBudgetStop | null) => ({ budgetStop: stop }) as BotRowFacts;

describe("runs stopped at their limit", () => {
  it("offers only a confirmed running-time stop", () => {
    const bots = ["stopped", "requested", "refused", "cost", "none"].map(bot);
    const found = limitStops(
      bots,
      new Map([
        ["stopped", facts({ state: "stopped", reason: "running_time" })],
        ["requested", facts({ state: "requested", reason: "running_time" })],
        ["refused", facts({ state: "refused", reason: "running_time" })],
        ["cost", facts({ state: "stopped", reason: "reported_cost" })],
        ["none", facts(null)],
      ]),
      new Map(bots.map((entry) => [entry.id, chat(entry.id)])),
    );
    expect(found.map((entry) => entry.dot.id)).toEqual(["stopped"]);
  });
});
