import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { describe, expect, it, vi } from "vitest";
import {
  selectClientErrorHandoff,
  sendClientErrorToAgent,
  type ClientErrorHandoffDeps,
} from "./handoff";

const agentA = { workspaceKey: "host-1:workspace-1", tabId: "tab-a", agentId: "agent-a" };
const agentB = { workspaceKey: "host-1:workspace-1", tabId: "tab-b", agentId: "agent-b" };
const agentC = { workspaceKey: "host-1:workspace-2", tabId: "tab-c", agentId: "agent-c" };

describe("selectClientErrorHandoff", () => {
  it("uses the only agent in the preferred workspace", () => {
    const selection = selectClientErrorHandoff({
      preferredWorkspaceKey: "host-1:workspace-1",
      agentsByWorkspace: [{ workspaceKey: "host-1:workspace-1", agents: [agentA] }],
    });

    expect(selection).toEqual({ kind: "agent", candidate: agentA });
  });

  it("uses the only agent across all loaded workspaces", () => {
    const selection = selectClientErrorHandoff({
      preferredWorkspaceKey: null,
      agentsByWorkspace: [{ workspaceKey: "host-1:workspace-2", agents: [agentC] }],
    });

    expect(selection).toEqual({ kind: "agent", candidate: agentC });
  });

  it("opens a draft in the preferred workspace when several agents exist", () => {
    const selection = selectClientErrorHandoff({
      preferredWorkspaceKey: "host-1:workspace-1",
      agentsByWorkspace: [{ workspaceKey: "host-1:workspace-1", agents: [agentA, agentB] }],
    });

    expect(selection).toEqual({ kind: "draft", workspaceKey: "host-1:workspace-1" });
  });

  it("refuses to choose between agents without a preferred workspace", () => {
    const selection = selectClientErrorHandoff({
      preferredWorkspaceKey: null,
      agentsByWorkspace: [{ workspaceKey: "host-1:workspace-1", agents: [agentA, agentB] }],
    });

    expect(selection).toEqual({ kind: "unavailable", reason: "no-target" });
  });

  it("does not draft into a workspace that is not loaded", () => {
    const selection = selectClientErrorHandoff({
      preferredWorkspaceKey: "host-1:workspace-9",
      agentsByWorkspace: [{ workspaceKey: "host-1:workspace-1", agents: [agentA, agentB] }],
    });

    expect(selection).toEqual({ kind: "unavailable", reason: "no-target" });
  });
});

interface FakeClient {
  getLastServerInfoMessage: () => { permissions?: string[] } | null;
  sendAgentMessage: ReturnType<typeof vi.fn>;
}

function makeClient(permissions?: string[]): { client: DaemonClient; fake: FakeClient } {
  const fake: FakeClient = {
    getLastServerInfoMessage: () => ({ permissions }),
    sendAgentMessage: vi.fn().mockResolvedValue(undefined),
  };
  return { client: fake as unknown as DaemonClient, fake };
}

function makeDeps(overrides: Partial<ClientErrorHandoffDeps> = {}): {
  deps: ClientErrorHandoffDeps;
  fake: FakeClient;
} {
  const { client, fake } = makeClient(["workspace.write"]);
  const deps: ClientErrorHandoffDeps = {
    getClient: () => client,
    getConnectionStatus: () => "online",
    getHostServerIds: () => ["host-1"],
    getSelectedServerId: () => null,
    getLastWorkspaceSelection: () => ({ serverId: "host-1", workspaceId: "workspace-1" }),
    getWorkspaceLayoutKeys: () => ["host-1:workspace-1"],
    getAgentsInWorkspace: () => [agentA],
    openDraft: vi.fn(),
    focusAgentTab: vi.fn(),
    ...overrides,
  };
  return { deps, fake };
}

describe("sendClientErrorToAgent", () => {
  it("sends to the resolved agent and focuses its tab", async () => {
    const { deps, fake } = makeDeps();
    const result = await sendClientErrorToAgent(
      { report: "client failed", serverId: "host-1", workspaceId: "workspace-1" },
      deps,
    );

    expect(result).toEqual({ outcome: "sent", serverId: "host-1", agentId: "agent-a" });
    expect(fake.sendAgentMessage).toHaveBeenCalledWith("agent-a", "client failed", {
      confirmRemoteAgent: true,
    });
    expect(deps.focusAgentTab).toHaveBeenCalledWith("host-1:workspace-1", "tab-a");
  });

  it("opens a draft when several agents exist in the workspace", async () => {
    const { deps, fake } = makeDeps({ getAgentsInWorkspace: () => [agentA, agentB] });
    const result = await sendClientErrorToAgent(
      { report: "client failed", serverId: "host-1", workspaceId: "workspace-1" },
      deps,
    );

    expect(result).toEqual({ outcome: "draft", serverId: "host-1" });
    expect(deps.openDraft).toHaveBeenCalledWith({
      serverId: "host-1",
      workspaceKey: "host-1:workspace-1",
      prompt: "client failed",
    });
    expect(fake.sendAgentMessage).not.toHaveBeenCalled();
  });

  it("refuses a session without agent access", async () => {
    const { client } = makeClient(["workspace.read"]);
    const { deps } = makeDeps({ getClient: () => client });
    const result = await sendClientErrorToAgent(
      { report: "client failed", serverId: "host-1" },
      deps,
    );

    expect(result).toEqual({ outcome: "unavailable", reason: "not-permitted" });
  });

  it("reports an unreachable host instead of throwing", async () => {
    const { deps } = makeDeps({ getClient: () => null, getConnectionStatus: () => "offline" });
    const result = await sendClientErrorToAgent(
      { report: "client failed", serverId: "host-1" },
      deps,
    );

    expect(result).toEqual({ outcome: "unavailable", reason: "offline" });
  });

  it("resolves no host when nothing is selected", async () => {
    const { deps } = makeDeps({ getHostServerIds: () => [], getSelectedServerId: () => null });
    const result = await sendClientErrorToAgent({ report: "client failed" }, deps);

    expect(result).toEqual({ outcome: "unavailable", reason: "no-host" });
  });

  it("falls back to the single saved host", async () => {
    const { deps } = makeDeps();
    const result = await sendClientErrorToAgent({ report: "client failed" }, deps);

    expect(result.outcome).toBe("sent");
  });
});
