import { describe, expect, it, vi } from "vitest";
import type { AgentModelDefinition } from "@getpaseo/protocol/agent-types";
import { createUpkeepModelPort } from "./upkeep.js";

const models: AgentModelDefinition[] = [
  { provider: "claude", id: "big", label: "Big" },
  { provider: "claude", id: "small", label: "Small", costTier: "low" },
  {
    provider: "claude",
    id: "gone",
    label: "Gone",
    retiresAt: "2020-01-01T00:00:00Z",
    replacement: "small",
  },
];

function fixture(labels: Record<string, string>, model: string | null = "big") {
  const agent = { provider: "claude", labels, config: { model } as { model: string | null } };
  const setModel = vi.fn(async (_id: string, next: string | null) => {
    agent.config.model = next;
  });
  const port = createUpkeepModelPort({
    getAgent: () => agent,
    listModels: async () => models,
    setModel,
  });
  return { agent, setModel, port };
}

describe("upkeep model for a reflection turn", () => {
  it("switches to the upkeep model and puts the Bot's own model back", async () => {
    const f = fixture({ "amble.upkeep.model": "claude/small" });
    const restore = await f.port("bot");
    expect(f.agent.config.model).toBe("small");
    await restore!();
    expect(f.agent.config.model).toBe("big");
  });

  it("runs a retired upkeep model on its replacement", async () => {
    const f = fixture({ "amble.upkeep.model": "claude/gone" });
    await f.port("bot");
    expect(f.setModel).toHaveBeenCalledWith("bot", "small");
  });

  it("changes nothing without a label, on another provider, for an unlisted model or a routed chat", async () => {
    for (const labels of [
      {},
      { "amble.upkeep.model": "codex/small" },
      { "amble.upkeep.model": "claude/ghost" },
      { "amble.upkeep.model": "claude/small", "amble.routing.enabled": "true" },
    ]) {
      const f = fixture(labels);
      expect(await f.port("bot")).toBeNull();
      expect(f.setModel).not.toHaveBeenCalled();
    }
  });

  it("does nothing when the Bot already runs on its upkeep model", async () => {
    const f = fixture({ "amble.upkeep.model": "claude/small" }, "small");
    expect(await f.port("bot")).toBeNull();
  });

  it("leaves a model the person changed during the turn alone", async () => {
    const f = fixture({ "amble.upkeep.model": "claude/small" });
    const restore = await f.port("bot");
    f.agent.config.model = "big-2";
    await restore!();
    expect(f.setModel).toHaveBeenCalledTimes(1);
    expect(f.agent.config.model).toBe("big-2");
  });
});
