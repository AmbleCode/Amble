import { describe, expect, it, vi } from "vitest";
import { CompanionController } from "./controller";
import type { AgentDto, HostEvent, HostService, TimelineDto } from "./contracts";
import type { ViewUpdate } from "./view";

const agent = (id = "a", workspaceId = "w"): AgentDto => ({
  id,
  workspaceId,
  name: id,
  provider: "codex",
  status: "idle",
  permissions: [
    {
      id: "permission",
      name: "shell",
      kind: "tool",
      actions: [{ id: "approve-once", label: "Allow once", behavior: "allow" }],
    },
  ],
});
const timeline = (id = "a"): TimelineDto => ({
  agentId: id,
  epoch: "e",
  rows: [{ seq: 1, kind: "assistant_message", text: id }],
  hasOlder: false,
});
function fixture(options: { allAgents?: boolean; detachThrows?: boolean; scopeKey?: string } = {}) {
  let listener: (event: HostEvent) => void = () => {};
  const host: HostService = {
    getState: () => ({ status: "connected" }),
    subscribe: (next) => {
      listener = next;
      return vi.fn(() => {
        if (options.detachThrows) throw new Error("listener detach failed");
      });
    },
    connect: vi.fn(async () => {
      listener({ type: "state", state: { status: "connected" } });
    }),
    reconnect: vi.fn(async () => {}),
    disconnect: vi.fn(async () => {}),
    dispose: vi.fn(async () => {}),
    listProjects: vi.fn(async () => []),
    listWorkspaces: vi.fn(async () => [
      { id: "w", projectId: "p", name: "Workspace", status: "done" },
      { id: "other", projectId: "p", name: "Other workspace", status: "done" },
    ]),
    listProviders: vi.fn(async () => [{ id: "codex", available: true }]),
    listModels: vi.fn(async () => [{ id: "model", label: "Model" }]),
    listAgents: vi.fn(async (workspaceId) => [
      agent(workspaceId === "other" ? "b" : "a", workspaceId),
    ]),
    createAgent: vi.fn(async () => agent("new")),
    selectAgent: vi.fn(async (id) => (id ? timeline(id) : null)),
    loadOlderHistory: vi.fn(async () => timeline()),
    send: vi.fn(async () => {}),
    stop: vi.fn(async () => {}),
    updateAgentSetting: vi.fn(async (_id, change) => ({ ...agent(), model: change.value })),
    respondToPermission: vi.fn(async () => {}),
  };
  const updates: ViewUpdate[] = [];
  const trusted = vi.fn(() => true);
  const chooseConnection = vi.fn(async () => ({ url: "wss://host/ws", password: "SECRET" }));
  const controller = new CompanionController(host, {
    publish: (update) => updates.push(update),
    trusted,
    scopeKey: () => options.scopeKey,
    chooseModel: async () => "model",
    chooseConnection,
    listAllAgents: options.allAgents,
  });
  return {
    controller,
    host,
    updates,
    trusted,
    chooseConnection,
    emit: (event: HostEvent) => listener(event),
  };
}

describe("companion controller boundaries", () => {
  it("uses the shared native host scope for renderer drafts", async () => {
    const f = fixture({ scopeKey: "a".repeat(64) });
    await f.controller.connectInput({ url: "wss://host-a/ws", password: "SECRET" });
    expect(f.controller.snapshot().hostScope).toBe("a".repeat(64));
  });
  it("projects runtime settings only for the selected writable agent and isolates host draft identities", async () => {
    const f = fixture();
    await f.controller.connectInput({ url: "wss://host-a/ws", password: "SECRET" });
    const firstScope = f.controller.snapshot().hostScope;
    expect(firstScope).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.stringify(f.controller.snapshot())).not.toContain("SECRET");
    f.emit({ type: "agent", agent: { ...agent(), modelUpdateSupported: true } });
    await f.controller.handle({
      type: "setAgentSetting",
      agentId: "a",
      setting: "model",
      value: "chosen",
    });
    expect(f.host.updateAgentSetting).toHaveBeenCalledOnce();
    expect(f.controller.snapshot().agents[0].model).toBe("chosen");
    await f.controller.handle({
      type: "setAgentSetting",
      agentId: "other",
      setting: "model",
      value: "denied",
    });
    expect(f.host.updateAgentSetting).toHaveBeenCalledOnce();
    await f.controller.connectInput({ url: "wss://host-b/ws", password: "SECRET" });
    expect(f.controller.snapshot().hostScope).not.toBe(firstScope);
    await f.controller.connectInput({ url: "wss://host-a/ws", password: "NEW_SECRET" });
    expect(f.controller.snapshot().hostScope).toBe(firstScope);
  });

  it("trust revocation prevents runtime setting writes", async () => {
    const f = fixture();
    await f.controller.refresh();
    f.emit({ type: "agent", agent: { ...agent(), modelUpdateSupported: true } });
    f.trusted.mockReturnValue(false);
    await f.controller.handle({
      type: "setAgentSetting",
      agentId: "a",
      setting: "model",
      value: "chosen",
    });
    expect(f.host.updateAgentSetting).not.toHaveBeenCalled();
  });

  it("an older thinking host offers update guidance without a settings write", async () => {
    const f = fixture();
    await f.controller.refresh();
    await f.controller.handle({
      type: "setAgentSetting",
      agentId: "a",
      setting: "thinking",
      value: "high",
    });
    expect(f.host.updateAgentSetting).not.toHaveBeenCalled();
    expect(f.controller.snapshot().detail).toMatch(/Update the selected Amble host/);
  });

  it("retires host authority even if the event listener fails to detach", async () => {
    const f = fixture({ detachThrows: true });
    const first = f.controller.dispose();
    expect(f.controller.dispose()).toBe(first);
    await first;
    expect(f.host.dispose).toHaveBeenCalledOnce();
    const before = f.updates.length;
    f.emit({ type: "agent", agent: agent("late") });
    expect(f.updates).toHaveLength(before);
  });
  it("the dedicated panel lists authorized agents across workspaces and supports unscoped conversations", async () => {
    const f = fixture({ allAgents: true });
    const standalone: AgentDto = { ...agent("standalone"), workspaceId: null };
    vi.mocked(f.host.listAgents).mockResolvedValueOnce([agent(), agent("b", "other"), standalone]);
    await f.controller.refresh();
    expect(f.host.listAgents).toHaveBeenCalledWith();
    expect(f.controller.snapshot().agents.map((row) => row.id)).toEqual(["a", "b", "standalone"]);
    await f.controller.handle({ type: "selectAgent", agentId: "standalone" });
    expect(f.controller.snapshot().selectedWorkspaceId).toBeUndefined();
    expect(f.controller.snapshot().timeline).toEqual(timeline("standalone"));
    await f.controller.handle({
      type: "send",
      agentId: "standalone",
      text: "continue",
      requestId: "standalone-send",
    });
    expect(f.host.send).toHaveBeenCalledWith("standalone", "continue");
    f.emit({ type: "agent", agent: agent("live", "other") });
    expect(f.controller.snapshot().agents.map((row) => row.id)).toContain("live");
    f.emit({ type: "agentRemoved", agentId: "standalone" });
    expect(f.controller.snapshot().selectedAgentId).toBeUndefined();
    expect(f.controller.snapshot().timeline).toBeUndefined();
  });

  it("all-agent visibility does not permit writes to another conversation or an unavailable workspace", async () => {
    const f = fixture({ allAgents: true });
    vi.mocked(f.host.listAgents).mockResolvedValueOnce([agent(), agent("b", "other")]);
    await f.controller.refresh();
    await f.controller.handle({
      type: "send",
      agentId: "b",
      text: "forged selection",
      requestId: "other-send",
    });
    expect(f.host.send).not.toHaveBeenCalled();
    await f.controller.handle({
      type: "start",
      workspaceId: "missing",
      providerId: "codex",
      model: "model",
    });
    expect(f.host.createAgent).not.toHaveBeenCalled();
    expect(f.updates).toContainEqual({
      type: "sendResult",
      agentId: "b",
      requestId: "other-send",
      ok: false,
    });
  });

  it("archived conversations remain readable but cannot send, stop or answer permissions", async () => {
    const f = fixture();
    vi.mocked(f.host.listAgents).mockResolvedValueOnce([
      { ...agent(), status: "running", archivedAt: "2026-10-07T03:00:00Z" },
    ]);
    await f.controller.refresh();
    expect(f.controller.snapshot().timeline).toEqual(timeline());
    await f.controller.handle({ type: "loadOlderHistory", agentId: "a" });
    expect(f.host.loadOlderHistory).toHaveBeenCalledOnce();
    await f.controller.handle({
      type: "send",
      agentId: "a",
      text: "change",
      requestId: "archived-send",
    });
    await f.controller.handle({ type: "stop", agentId: "a" });
    await f.controller.handle({
      type: "permission",
      agentId: "a",
      requestId: "permission",
      actionId: "approve-once",
    });
    expect(f.host.send).not.toHaveBeenCalled();
    expect(f.host.stop).not.toHaveBeenCalled();
    expect(f.host.respondToPermission).not.toHaveBeenCalled();
    expect(f.updates).toContainEqual({
      type: "sendResult",
      agentId: "a",
      requestId: "archived-send",
      ok: false,
    });
    expect(f.controller.snapshot().detail).toMatch(/archived/);
    expect(f.controller.snapshot().connection).not.toBe("denied");
  });

  it("discards a connection dialog that finishes after disconnect and rechecks trust", async () => {
    const f = fixture();
    let resolve!: (input: { url: string; password: string }) => void;
    f.chooseConnection.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const pending = f.controller.handle({ type: "connect" });
    await f.controller.disconnect();
    resolve({ url: "wss://old/ws", password: "SECRET" });
    await pending;
    expect(f.host.connect).not.toHaveBeenCalled();
    f.trusted.mockReturnValue(false);
    await f.controller.handle({ type: "connect" });
    expect(f.host.connect).not.toHaveBeenCalled();
  });
  it("shows actionable local host recovery without exposing the underlying error", async () => {
    const f = fixture();
    f.chooseConnection.mockRejectedValueOnce(
      Object.assign(new Error("secret /private/home"), { code: "AMBLE_LOCAL_HOST_UNAVAILABLE" }),
    );
    await f.controller.handle({ type: "connect" });
    expect(f.controller.snapshot().detail).toMatch(/Start Amble or the CLI host/);
    expect(JSON.stringify(f.updates)).not.toContain("/private/home");
  });
  it("does not submit a permission twice while its first response is pending", async () => {
    const f = fixture();
    await f.controller.refresh();
    let resolve!: () => void;
    vi.mocked(f.host.respondToPermission).mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const action = {
      type: "permission",
      agentId: "a",
      requestId: "permission",
      actionId: "approve-once",
    } as const;
    const first = f.controller.handle(action);
    await f.controller.handle(action);
    expect(f.host.respondToPermission).toHaveBeenCalledOnce();
    resolve();
    await first;
  });
  it("keeps a pending send busy through unrelated provider selection", async () => {
    const f = fixture();
    await f.controller.refresh();
    let resolve!: () => void;
    vi.mocked(f.host.send).mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const first = f.controller.handle({
      type: "send",
      agentId: "a",
      text: "change",
      requestId: "r1",
    });
    await f.controller.handle({ type: "selectProvider", providerId: "codex" });
    await f.controller.handle({ type: "send", agentId: "a", text: "change", requestId: "r2" });
    expect(f.host.send).toHaveBeenCalledOnce();
    expect(f.controller.snapshot().busy).toBe(true);
    resolve();
    await first;
    expect(f.controller.snapshot().busy).toBe(false);
  });
  it("returns the same pending disposal so deactivate can await cleanup", async () => {
    const f = fixture();
    let resolve!: () => void;
    vi.mocked(f.host.dispose).mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const first = f.controller.dispose();
    expect(f.controller.dispose()).toBe(first);
    expect(f.host.dispose).toHaveBeenCalledOnce();
    resolve();
    await first;
  });
  it("projects catalog and conversation without connection secrets", async () => {
    const f = fixture();
    await f.controller.handle({ type: "connect" });
    expect(f.controller.snapshot().selectedAgentId).toBe("a");
    expect(f.controller.snapshot().models).toEqual([{ id: "model", label: "Model" }]);
    expect(JSON.stringify(f.updates)).not.toContain("SECRET");
    await f.controller.dispose();
  });
  it("rejects a forged agent and acknowledges rejection so the draft remains retryable", async () => {
    const f = fixture();
    await f.controller.refresh();
    await f.controller.handle({ type: "send", agentId: "forged", text: "change", requestId: "r" });
    expect(f.host.send).not.toHaveBeenCalled();
    expect(f.updates).toContainEqual({
      type: "sendResult",
      agentId: "forged",
      requestId: "r",
      ok: false,
    });
  });
  it("denies writes after trust is revoked and preserves the failed-send acknowledgement", async () => {
    const f = fixture();
    await f.controller.refresh();
    f.trusted.mockReturnValue(false);
    await f.controller.handle({ type: "send", agentId: "a", text: "change", requestId: "r" });
    await f.controller.handle({
      type: "permission",
      agentId: "a",
      requestId: "permission",
      actionId: "approve-once",
    });
    expect(f.host.send).not.toHaveBeenCalled();
    expect(f.host.respondToPermission).not.toHaveBeenCalled();
    expect(f.updates).toContainEqual({
      type: "sendResult",
      agentId: "a",
      requestId: "r",
      ok: false,
    });
  });
  it("routes only the actual current provider permission option", async () => {
    const f = fixture();
    await f.controller.refresh();
    await f.controller.handle({
      type: "permission",
      agentId: "a",
      requestId: "permission",
      actionId: "forged",
    });
    expect(f.host.respondToPermission).not.toHaveBeenCalled();
    await f.controller.handle({
      type: "permission",
      agentId: "a",
      requestId: "permission",
      actionId: "approve-once",
    });
    expect(f.host.respondToPermission).toHaveBeenCalledWith("a", "permission", "approve-once");
  });
  it("keeps the newer workspace when an earlier list returns late", async () => {
    const f = fixture();
    await f.controller.refresh();
    let release!: (agents: AgentDto[]) => void;
    vi.mocked(f.host.listAgents).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    const older = f.controller.handle({ type: "selectWorkspace", workspaceId: "w" });
    await Promise.resolve();
    await f.controller.handle({ type: "selectWorkspace", workspaceId: "other" });
    release([agent()]);
    await older;
    expect(f.controller.snapshot().selectedAgentId).toBe("b");
    expect(f.controller.snapshot().agents.map((entry) => entry.id)).toEqual(["b"]);
  });
  it("does not replace selected history with another agent's event", async () => {
    const f = fixture();
    await f.controller.refresh();
    f.emit({ type: "timeline", timeline: timeline("other") });
    expect(f.controller.snapshot().timeline?.agentId).toBe("a");
  });
  it("prevents duplicate sends and reports fixed safe failure details", async () => {
    const f = fixture();
    await f.controller.refresh();
    let reject!: (error: Error) => void;
    vi.mocked(f.host.send).mockImplementationOnce(
      () =>
        new Promise((_, fail) => {
          reject = fail;
        }),
    );
    const first = f.controller.handle({
      type: "send",
      agentId: "a",
      text: "change",
      requestId: "r1",
    });
    await f.controller.handle({ type: "send", agentId: "a", text: "change", requestId: "r2" });
    expect(f.host.send).toHaveBeenCalledTimes(1);
    expect(f.controller.snapshot().busy).toBe(true);
    reject(new Error("raw-password=SECRET"));
    await first;
    expect(JSON.stringify(f.updates)).not.toContain("SECRET");
    expect(f.updates).toContainEqual({
      type: "sendResult",
      agentId: "a",
      requestId: "r2",
      ok: false,
    });
  });
  it("ignores late async results after disposal", async () => {
    const f = fixture();
    let release!: (value: []) => void;
    vi.mocked(f.host.listWorkspaces).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    const pending = f.controller.refresh();
    await f.controller.dispose();
    const count = f.updates.length;
    release([]);
    await pending;
    expect(f.updates).toHaveLength(count);
    expect(f.host.dispose).toHaveBeenCalledOnce();
  });
});

it("new-agent workspace and provider are independent of the all-agent list selection", async () => {
  const f = fixture({ allAgents: true });
  await f.controller.refresh();
  await f.controller.handle({
    type: "start",
    workspaceId: "other",
    providerId: "codex",
    model: "exact/model",
  });
  expect(f.host.createAgent).toHaveBeenCalledWith({
    workspaceId: "other",
    provider: "codex",
    model: "exact/model",
  });
});

it("catalogs retain last known models on failure and fence responses from another connection", async () => {
  const f = fixture({ allAgents: true });
  await f.controller.refresh();
  await f.controller.handle({ type: "loadModelCatalog", providerId: "codex" });
  vi.mocked(f.host.listModels).mockRejectedValueOnce(new Error("private"));
  await f.controller.handle({ type: "loadModelCatalog", providerId: "codex" });
  expect(f.controller.snapshot().catalogs?.codex).toEqual({
    status: "error",
    stale: true,
    models: [{ id: "model", label: "Model" }],
  });
  let resolve!: (value: Array<{ id: string; label: string }>) => void;
  vi.mocked(f.host.listModels).mockReturnValueOnce(
    new Promise((done) => {
      resolve = done;
    }),
  );
  const request = f.controller.handle({ type: "loadModelCatalog", providerId: "codex" });
  await f.controller.disconnect();
  resolve([{ id: "old-host", label: "Old host" }]);
  await request;
  expect(f.controller.snapshot().catalogs).toBeUndefined();
});

it("unknown orchestration save keeps confirmed settings and requires reconciliation before retry", async () => {
  const f = fixture({ allAgents: true });
  await f.controller.refresh();
  const value = { enabled: false, orchestrator: null, subAgents: [] };
  f.host.getOrchestration = vi.fn(async () => value);
  f.host.updateOrchestration = vi.fn(async () => {
    throw new Error("unconfirmed");
  });
  await f.controller.handle({ type: "loadOrchestration" });
  await f.controller.handle({ type: "saveOrchestration", patch: { enabled: true } });
  expect(f.controller.snapshot()).toMatchObject({
    orchestrationStatus: "unknown",
    orchestration: value,
  });
  await f.controller.handle({ type: "saveOrchestration", patch: { enabled: true } });
  expect(f.host.updateOrchestration).toHaveBeenCalledOnce();
  await f.controller.handle({ type: "loadOrchestration" });
  expect(f.controller.snapshot().orchestrationStatus).toBe("ready");
});
