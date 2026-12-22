import { describe, expect, it, vi } from "vitest";
import type { Dot, DotChat } from "../model";
import { EMPTY_ROW_FACTS, type BotBudgetStop } from "./row-facts-model";

vi.mock("@/runtime/host-runtime", () => ({ getHostRuntimeStore: vi.fn() }));
vi.mock("../mascot", () => ({ DotMascot: () => null }));
vi.mock("../styles", () => ({ useChordsStyles: () => ({}) }));
vi.mock("./hub-styles", () => ({ hubStyles: {} }));
vi.mock("../kit/strings", () => ({ useBotsStrings: () => ({ t: (text: string) => text }) }));
vi.mock("@/components/ui/button", () => ({ Button: () => null }));

const { limitStops } = await import("./limit-stops");

const bot = (id: string) => ({ id, name: id }) as Dot;
const chat = (dotId: string) => ({ dotId, draftId: dotId }) as DotChat;
const facts = (stop: BotBudgetStop | null) => ({ ...EMPTY_ROW_FACTS, budgetStop: stop });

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
