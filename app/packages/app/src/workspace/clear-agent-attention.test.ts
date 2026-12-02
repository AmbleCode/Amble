import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => {
  const clearAgentAttention = vi.fn(async () => {});
  return {
    clearAgentAttention,
    state: {
      sessions: {} as Record<
        string,
        { agents: Map<string, unknown>; agentDetails: Map<string, unknown> } | undefined
      >,
    },
    client: { clearAgentAttention } as { clearAgentAttention: typeof clearAgentAttention } | null,
  };
});

vi.mock("@/stores/session-store", () => ({
  useSessionStore: { getState: () => h.state },
}));

vi.mock("@/runtime/host-runtime", () => ({
  getHostRuntimeStore: () => ({ getClient: () => h.client }),
}));

const { clearAgentAttentionOnSelect } = await import("./clear-agent-attention");

function seedAgent(
  serverId: string,
  agentId: string,
  agent: { requiresAttention: boolean; attentionReason: string | null },
) {
  h.state.sessions[serverId] = {
    agents: new Map([[agentId, agent]]),
    agentDetails: new Map(),
  };
}

describe("clearAgentAttentionOnSelect", () => {
  beforeEach(() => {
    h.state.sessions = {};
    h.client = { clearAgentAttention: h.clearAgentAttention };
    h.clearAgentAttention.mockClear();
  });

  it("clears finished attention when the agent tab is selected", () => {
    seedAgent("host-a", "agent-1", { requiresAttention: true, attentionReason: "finished" });
    clearAgentAttentionOnSelect("host-a", "agent-1");
    expect(h.clearAgentAttention).toHaveBeenCalledWith("agent-1");
  });

  it("clears error attention", () => {
    seedAgent("host-a", "agent-1", { requiresAttention: true, attentionReason: "error" });
    clearAgentAttentionOnSelect("host-a", "agent-1");
    expect(h.clearAgentAttention).toHaveBeenCalledWith("agent-1");
  });

  it("leaves permission attention alone", () => {
    seedAgent("host-a", "agent-1", { requiresAttention: true, attentionReason: "permission" });
    clearAgentAttentionOnSelect("host-a", "agent-1");
    expect(h.clearAgentAttention).not.toHaveBeenCalled();
  });

  it("does nothing when the agent is already read", () => {
    seedAgent("host-a", "agent-1", { requiresAttention: false, attentionReason: null });
    clearAgentAttentionOnSelect("host-a", "agent-1");
    expect(h.clearAgentAttention).not.toHaveBeenCalled();
  });

  it("does nothing for an unknown agent", () => {
    clearAgentAttentionOnSelect("host-a", "missing");
    expect(h.clearAgentAttention).not.toHaveBeenCalled();
  });

  it("does nothing when the host is disconnected", () => {
    seedAgent("host-a", "agent-1", { requiresAttention: true, attentionReason: "finished" });
    h.client = null;
    clearAgentAttentionOnSelect("host-a", "agent-1");
    expect(h.clearAgentAttention).not.toHaveBeenCalled();
  });
});
