import { describe, expect, it } from "vitest";
import { createBotHandoffToolGuard } from "./tool-guard.js";

const limited = createBotHandoffToolGuard({
  serverId: "here",
  gate: async () => async (id) => id === "friend-1" || id === "self",
  agentIds: async () => ["friend-1", "other-2", "self"],
  scheduleTarget: async (id) =>
    ({
      mine: { type: "agent", agentId: "self" },
      theirs: { type: "agent", agentId: "other-2" },
      fresh: { type: "new-agent" },
    })[id] ?? null,
});
const call = (name: string, input: unknown) => limited("self", name, input);
const refused = "BOT_HANDOFF_TARGET_NOT_ALLOWED";

describe("createBotHandoffToolGuard", () => {
  it("allows a listed target and refuses the rest, by id or prefix", async () => {
    await expect(call("send_agent_prompt", { agentId: "friend-1" })).resolves.toBeUndefined();
    await expect(call("send_agent_prompt", { agentId: "friend" })).resolves.toBeUndefined();
    for (const agentId of ["other-2", "OTHER", "", undefined])
      await expect(call("send_agent_prompt", { agentId })).rejects.toThrow(refused);
    await expect(call("respond_to_permission", { agentId: "other-2" })).rejects.toThrow(refused);
  });

  it("refuses the ways around the list", async () => {
    const attempts: [string, unknown][] = [
      ["send_agent_prompt", { agentId: "friend-1", serverId: "there" }],
      ["cross_host_agent", { operation: "send" }],
      ["create_bot", {}],
      ["create_schedule", {}],
      ["update_schedule", { id: "theirs" }],
      ["run_schedule_once", { id: "fresh" }],
      ["create_agent", { relationship: { kind: "detached" } }],
      ["create_agent", { serverId: "there" }],
      ["create_agents", { workers: [{}, { detached: true }] }],
      ["update_agent", { labels: { "amble.parent-agent-id": "" } }],
      ["update_agent", { labels: { "paseo.parent-agent-id": "" } }],
    ];
    for (const [name, input] of attempts) await expect(call(name, input)).rejects.toThrow(refused);
  });

  it("keeps a limited Bot's own work", async () => {
    await call("cross_host_agent", { operation: "discover" });
    await call("update_schedule", { id: "mine" });
    await call("create_agent", { relationship: { kind: "subagent" }, serverId: "here" });
    await call("update_agent", { name: "x" });
  });

  it("touches nothing when the caller has no rule", async () => {
    const open = createBotHandoffToolGuard({
      serverId: "here",
      gate: async () => null,
      agentIds: async () => [],
      scheduleTarget: async () => null,
    });
    await expect(open("self", "create_bot", {})).resolves.toBeUndefined();
  });
});
