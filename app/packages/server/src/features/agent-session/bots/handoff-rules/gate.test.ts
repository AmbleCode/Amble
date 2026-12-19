import { describe, expect, it } from "vitest";
import { botHandoffGate, type BotHandoffGateAgent, type BotHandoffGatePorts } from "./gate.js";
import type { BotHandoffRules } from "./service.js";

const PARENT = "paseo.parent-agent-id";
const agents: BotHandoffGateAgent[] = [
  { agentId: "a", labels: {} },
  { agentId: "b", labels: {} },
  { agentId: "c", labels: {} },
  { agentId: "a-helper", labels: { [PARENT]: "a" } },
  { agentId: "c-helper", labels: { [PARENT]: "c" } },
  { agentId: "chat", labels: {} },
];
const BOTS: Record<string, string> = { a: "dot-a", b: "dot-b", c: "dot-c" };

function ports(rules: () => Promise<BotHandoffRules>): BotHandoffGatePorts {
  return {
    rules,
    agents: async () => agents,
    botIds: async (agent) => (BOTS[agent.agentId] ? [BOTS[agent.agentId]!] : []),
  };
}
const saved = (rules: BotHandoffRules) => ports(async () => rules);

describe("botHandoffGate", () => {
  it("leaves a setup with no rules untouched", async () => {
    expect(await botHandoffGate(saved({}), "a")).toBeNull();
  });

  it("leaves Bots without a rule and ordinary chats untouched", async () => {
    const rules = saved({ "dot-a": { mode: "none", botIds: [] } });
    expect(await botHandoffGate(rules, "b")).toBeNull();
    expect(await botHandoffGate(rules, "chat")).toBeNull();
  });

  it("No one refuses every other Bot and its helpers", async () => {
    const gate = await botHandoffGate(saved({ "dot-a": { mode: "none", botIds: [] } }), "a");
    for (const id of ["b", "c", "c-helper"]) expect(await gate!(id)).toBe(false);
    for (const id of ["a", "a-helper", "chat"]) expect(await gate!(id)).toBe(true);
  });

  it("Only these allows the listed Bots", async () => {
    const gate = await botHandoffGate(saved({ "dot-a": { mode: "only", botIds: ["dot-b"] } }), "a");
    expect(await gate!("b")).toBe(true);
    expect(await gate!("c")).toBe(false);
    expect(await gate!("c-helper")).toBe(false);
  });

  it("puts a Bot's helper under the Bot's rule", async () => {
    const gate = await botHandoffGate(saved({ "dot-a": { mode: "none", botIds: [] } }), "a-helper");
    expect(await gate!("b")).toBe(false);
    expect(await gate!("a")).toBe(true);
  });

  it("blocks every Bot, and no ordinary chat, when the rules cannot be read", async () => {
    const broken = ports(async () => {
      throw new Error("damaged");
    });
    const gate = await botHandoffGate(broken, "b");
    expect(await gate!("c")).toBe(false);
    expect(await botHandoffGate(broken, "chat")).toBeNull();
  });
});
