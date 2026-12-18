import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { DEVELOPER_PERMISSIONS } from "@getpaseo/protocol/developer-access";
import { DAEMON_PERMISSIONS } from "@getpaseo/protocol/messages";
vi.mock("@/runtime/host-runtime", () => ({ getHostRuntimeStore: vi.fn() }));
vi.mock("@/desktop/host", () => ({ getDesktopHost: vi.fn() }));
vi.mock("../../diagnostics/error-history", () => ({
  stripSecretsFromText: (text: string) => text.replace(/token=[^\s]+/g, "token=[redacted]"),
}));
import { executeCrossHostAgentRequest } from "./agent-bridge";

const identity = { clientGeneration: 1, activeConnectionId: "connected" };
const request = (overrides = {}) => ({
  requestId: randomUUID(),
  operation: "discover",
  ...overrides,
});
function target(serverId: string, permissions: readonly string[] = DAEMON_PERMISSIONS) {
  return {
    getConnectionState: vi.fn(() => ({ status: "connected" })),
    getLastServerInfoMessage: vi.fn(() => ({ serverId, permissions })),
    listProjects: vi.fn(async () => ({
      projects: [{ projectId: "project", projectKey: "project-key" }],
    })),
    fetchWorkspaces: vi.fn(async () => ({
      entries: [
        { id: "workspace", projectId: "project", projectDisplayName: "Amble", name: "main" },
      ],
      pageInfo: { hasMore: false, nextCursor: null as string | null },
    })),
    fetchAgents: vi.fn(async () => ({
      entries: [
        {
          project: { projectKey: "project-key" },
          agent: {
            id: "worker",
            workspaceId: "workspace",
            title: "Fix native input token=secret",
            provider: "codex",
            model: "gpt-6.1-sol",
            status: "running",
            updatedAt: "2026-10-12",
            pendingPermissions: [],
          },
        },
      ],
      pageInfo: { hasMore: false, nextCursor: null as string | null },
    })),
  };
}
function fixture() {
  const mac = target("mac");
  const windows = target("windows");
  const clients: Record<string, ReturnType<typeof target>> = { mac, windows };
  const guards = {
    listHosts: () => [
      { serverId: "mac", label: "Mac" },
      { serverId: "windows", label: "Windows" },
    ],
    getIdentity: vi.fn(() => identity),
    authorizeWrite: vi.fn(async () => false),
    authorizeRequest: vi.fn(async (): Promise<"owner" | "developer" | null> => "owner"),
  };
  const run = (input: unknown = request()) =>
    executeCrossHostAgentRequest(
      input,
      (id) => (clients[id] as unknown as DaemonClient) ?? null,
      guards,
    );
  return { mac, windows, clients, guards, run };
}
afterEach(() => vi.useRealTimers());
describe("cross-host candidate discovery", () => {
  it("discovers running agents and exact placement on both computers without user-supplied IDs", async () => {
    const { run, mac, windows, guards } = fixture();
    const result = await run();
    expect(result).toMatchObject({
      operation: "discover",
      status: "ok",
      hasMoreHosts: false,
      hosts: [
        {
          serverId: "mac",
          status: "ok",
          workspaces: [{ projectId: "project", workspaceId: "workspace" }],
          agents: [
            {
              agentId: "worker",
              projectId: "project",
              title: "Fix native input token=[redacted]",
              status: "running",
              model: "gpt-6.1-sol",
            },
          ],
        },
        { serverId: "windows", status: "ok", agents: [{ agentId: "worker" }] },
      ],
    });
    expect(mac.fetchAgents).toHaveBeenCalledOnce();
    expect(windows.fetchAgents).toHaveBeenCalledOnce();
    expect(guards.authorizeWrite).not.toHaveBeenCalled();
    expect(JSON.stringify(result)).not.toContain("secret");
  });
  it("keeps empty and offline hosts distinct from a failed or denied search", async () => {
    const { run, mac, windows } = fixture();
    mac.fetchAgents.mockResolvedValue({
      entries: [],
      pageInfo: { hasMore: false, nextCursor: null },
    });
    windows.getConnectionState.mockReturnValue({ status: "disconnected" });
    const result = await run();
    expect(result.hosts).toMatchObject([
      { status: "ok", agents: [] },
      { status: "unavailable", agents: [], code: "CROSS_HOST_TARGET_DISCONNECTED" },
    ]);
    expect(windows.fetchWorkspaces).not.toHaveBeenCalled();
  });
  it("reports a saved computer with no live client as disconnected, not changed", async () => {
    const { run, clients } = fixture();
    delete clients.windows;
    const result = await run();
    expect(result.hosts).toMatchObject([
      { serverId: "mac", status: "ok" },
      { serverId: "windows", status: "unavailable", code: "CROSS_HOST_TARGET_DISCONNECTED" },
    ]);
  });
  it("denies app-only targets before reading their directories", async () => {
    const { run, mac } = fixture();
    mac.getLastServerInfoMessage.mockReturnValue({
      serverId: "mac",
      permissions: ["workspace.read"],
    });
    expect((await run(request({ serverId: "mac" }))).hosts).toMatchObject([
      { status: "denied", agents: [], workspaces: [] },
    ]);
    expect(mac.fetchWorkspaces).not.toHaveBeenCalled();
  });
  it("denies a retired Developer role on both the source and the target (Viewer, never widened)", async () => {
    const { run, mac, windows, guards } = fixture();
    guards.authorizeRequest.mockResolvedValue("developer");
    mac.getLastServerInfoMessage.mockReturnValue({
      serverId: "mac",
      permissions: DEVELOPER_PERMISSIONS,
    });
    const result = await run();
    expect(result.hosts).toMatchObject([
      { status: "denied", agents: [], workspaces: [] },
      { status: "denied", agents: [], workspaces: [] },
    ]);
    expect(mac.fetchAgents).not.toHaveBeenCalled();
    expect(windows.fetchAgents).not.toHaveBeenCalled();
  });
  it("drops gathered metadata when source authority is revoked", async () => {
    const { run, guards, mac } = fixture();
    mac.fetchAgents.mockImplementation(async () => {
      guards.authorizeRequest.mockResolvedValue(null);
      return { entries: [], pageInfo: { hasMore: false, nextCursor: null } };
    });
    expect(await run()).toMatchObject({ status: "denied", code: "CROSS_HOST_GRANT_REVOKED" });
    expect((await run()).hosts).toBeUndefined();
  });
  it("rejects a replacement connection instead of delivering its predecessor's agents", async () => {
    const { run, guards, mac } = fixture();
    mac.fetchAgents.mockImplementation(async () => {
      guards.getIdentity.mockReturnValue({ ...identity, clientGeneration: 2 });
      return { entries: [], pageInfo: { hasMore: false, nextCursor: null } };
    });
    const result = await run(request({ serverId: "mac" }));
    expect(result.hosts).toMatchObject([
      { status: "unavailable", agents: [], workspaces: [], code: "CROSS_HOST_TARGET_CHANGED" },
    ]);
  });
  it("excludes archived/private agents and honors exact project/workspace filters", async () => {
    const { run, mac, windows } = fixture();
    const original = await mac.fetchAgents();
    mac.fetchAgents.mockResolvedValue({
      ...original,
      entries: [
        ...original.entries,
        {
          ...original.entries[0]!,
          agent: { ...original.entries[0]!.agent, id: "outside", workspaceId: "other" },
        },
        {
          ...original.entries[0]!,
          agent: { ...original.entries[0]!.agent, id: "private", internal: true },
        },
        {
          ...original.entries[0]!,
          agent: { ...original.entries[0]!.agent, id: "archived", archivedAt: "2026-10-12" },
        },
      ],
    } as never);
    const result = await run(
      request({ serverId: "mac", projectId: "project", workspaceId: "workspace" }),
    );
    expect(result.hosts?.[0]?.agents.map((agent) => agent.agentId)).toEqual(["worker"]);
    expect(windows.fetchAgents).not.toHaveBeenCalled();
  });
  it("returns independent page cursors and forwards continuation and background choices", async () => {
    const { run, mac } = fixture();
    mac.fetchAgents.mockResolvedValue({
      entries: [],
      pageInfo: { hasMore: true, nextCursor: "agents-next" },
    });
    mac.fetchWorkspaces.mockResolvedValue({
      entries: [],
      pageInfo: { hasMore: true, nextCursor: "workspaces-next" },
    });
    const input = request({
      serverId: "mac",
      limit: 10,
      includeBackground: true,
      workspaceCursor: "workspaces-page",
      agentCursor: "agents-page",
    });
    expect((await run(input)).hosts?.[0]).toMatchObject({
      workspaceCursor: "workspaces-next",
      agentCursor: "agents-next",
    });
    expect(mac.fetchAgents).toHaveBeenCalledWith(
      expect.objectContaining({
        filter: { includeArchived: false, includeBackground: true },
        page: { limit: 10, cursor: "agents-page" },
      }),
    );
    expect(mac.fetchWorkspaces).toHaveBeenCalledWith({
      includeBackground: true,
      page: { limit: 10, cursor: "workspaces-page" },
    });
  });
  it("resolves agent placement when its workspace lies on a different directory page", async () => {
    const { run, mac } = fixture();
    mac.fetchWorkspaces.mockResolvedValue({
      entries: [],
      pageInfo: { hasMore: true, nextCursor: "later-workspace" },
    });
    const result = await run(
      request({ serverId: "mac", projectId: "project", workspaceId: "workspace" }),
    );
    expect(result.hosts?.[0]?.agents).toMatchObject([
      { agentId: "worker", projectId: "project", workspaceId: "workspace" },
    ]);
    expect(mac.fetchAgents).toHaveBeenCalledWith(
      expect.objectContaining({ filter: { includeArchived: false, projectKeys: ["project-key"] } }),
    );
  });
  it("reports incomplete placement explicitly on older catalogs instead of claiming no candidate exists", async () => {
    const { run, mac } = fixture();
    mac.fetchWorkspaces.mockResolvedValue({
      entries: [],
      pageInfo: { hasMore: false, nextCursor: null },
    });
    mac.listProjects.mockResolvedValue({ projects: [{ projectId: "project" }] } as never);
    expect(
      (await run(request({ serverId: "mac", projectId: "project" }))).hosts?.[0],
    ).toMatchObject({ code: "CROSS_HOST_DISCOVERY_PARTIAL", agents: [] });
  });
  it("continues the host catalog beyond its bounded first page", async () => {
    const { run, guards, clients } = fixture();
    const hosts = Array.from({ length: 17 }, (_, index) => ({
      serverId: "host-" + index,
      label: "Computer " + index,
    }));
    guards.listHosts = () => hosts;
    for (const host of hosts) clients[host.serverId] = target(host.serverId);
    const first = await run();
    expect(first.hosts).toHaveLength(4);
    expect(first.nextHostOffset).toBe(4);
    const second = await run(request({ hostOffset: first.nextHostOffset }));
    expect(second.hosts?.[0]).toMatchObject({ serverId: "host-4", status: "ok" });
    const last = await run(request({ hostOffset: 16 }));
    expect(last.hosts).toMatchObject([{ serverId: "host-16", status: "ok" }]);
    expect(last.hasMoreHosts).toBe(false);
  });
  it("uses smaller host-owned pages to stay within existing IPC and CLI response bounds", async () => {
    const { run, mac } = fixture();
    const original = await mac.fetchAgents();
    const entry = (index: number) => ({
      ...original.entries[0]!,
      agent: { ...original.entries[0]!.agent, id: "worker-" + index, title: "x".repeat(200) },
    });
    mac.fetchAgents.mockImplementation(async (...args: unknown[]) => {
      const options = args[0] as { page: { limit: number } };
      const entries = [];
      for (let index = 0; index < options.page.limit; index++) entries.push(entry(index));
      return {
        entries,
        pageInfo: { hasMore: true, nextCursor: "after-" + options.page.limit },
      };
    });
    const result = await run(request({ serverId: "mac", limit: 100 }));
    expect(JSON.stringify(result).length).toBeLessThan(16_384);
    expect(result.hosts?.[0]?.agentCursor).toBe("after-" + result.hosts?.[0]?.agents.length);
    expect(mac.fetchAgents.mock.calls.length).toBeGreaterThan(1);
  });
  it("preserves long provider/model identifiers exactly instead of offering a clipped identity", async () => {
    const { run, mac } = fixture();
    const original = await mac.fetchAgents();
    const provider = "provider-" + "x".repeat(200);
    const model = "model-" + "y".repeat(200);
    mac.fetchAgents.mockResolvedValue({
      ...original,
      entries: [
        { ...original.entries[0]!, agent: { ...original.entries[0]!.agent, provider, model } },
      ],
    });
    expect((await run(request({ serverId: "mac" }))).hosts?.[0]?.agents[0]).toMatchObject({
      provider,
      model,
    });
  });
  it("bounds stalled discovery and keeps healthy host results", async () => {
    vi.useFakeTimers();
    const { run, mac } = fixture();
    mac.fetchWorkspaces.mockImplementation(() => new Promise(() => {}));
    const pending = run();
    await vi.advanceTimersByTimeAsync(40_000);
    expect((await pending).hosts).toMatchObject([
      { status: "unavailable", code: "CROSS_HOST_DISCOVERY_TIMEOUT" },
      { status: "ok" },
    ]);
  });
});
describe("cross-host Bot listing", () => {
  const chat = (serverId: string, agentId: string, dotId: string) => ({
    draftId: `chat-${agentId}`,
    dotId,
    pageId: null,
    title: "Hello",
    createdAt: 1,
    serverId,
    workspaceId: "workspace",
    agentId,
  });
  const listed = (id: string, labels: Record<string, string> = {}) => ({
    project: { projectKey: "project-key" },
    agent: { id, workspaceId: "workspace", title: null, status: "idle", labels },
  });
  const descriptor = {
    version: 1,
    dotId: "dot-jett",
    name: "Jett",
    instructions: "Research token=secret",
    createdAt: 1,
  };
  function withBots(client: ReturnType<typeof target>, serverId: string) {
    client.getLastServerInfoMessage.mockReturnValue({
      serverId,
      permissions: DAEMON_PERMISSIONS,
      features: { botSync: true },
    } as never);
    client.fetchAgents.mockResolvedValue({
      entries: [
        listed("sora-chat"),
        listed("jett-chat", { "lyre.song.agent.v1": JSON.stringify(descriptor) }),
        listed("lead"),
        listed("ordinary"),
      ],
      pageInfo: { hasMore: false, nextCursor: null },
    } as never);
    const bots = vi.fn(async () => ({
      type: "document",
      document: {
        version: 1,
        bots: [
          { id: "dot-sora", name: "Sora", instructions: "Market" },
          { id: "coordinator-project", name: "Lead", instructions: "Coordinate" },
        ],
        spaces: [],
        projects: [],
        chats: [
          chat(serverId, "sora-chat", "dot-sora"),
          chat(serverId, "lead", "coordinator-project"),
          // Saved on this computer about another one: not this computer's Bot.
          chat("elsewhere", "ordinary", "dot-sora"),
        ],
      },
    }));
    Object.assign(client, { bots });
    return bots;
  }

  it("lists labelled and app-made Bots on every computer, and nothing else", async () => {
    const { run, mac, windows } = fixture();
    withBots(mac, "mac");
    withBots(windows, "windows");
    const result = await run(request({ bots: true }));
    const bots = [
      {
        agentId: "jett-chat",
        name: "Jett",
        role: "Research token=[redacted]",
        projectId: "project",
        workspaceId: "workspace",
        status: "idle",
      },
      { agentId: "sora-chat", name: "Sora", role: "Market", projectId: "project" },
    ];
    expect(result).toMatchObject({
      status: "ok",
      hosts: [
        { serverId: "mac", status: "ok", workspaces: [], agents: [], bots },
        { serverId: "windows", status: "ok", bots },
      ],
    });
    expect((result as { hosts: { bots: unknown[] }[] }).hosts[0]!.bots).toHaveLength(2);
    expect(mac.fetchWorkspaces).not.toHaveBeenCalled();
  });

  it("still lists labelled Bots on a computer without a saved Bots document", async () => {
    const { run, mac } = fixture();
    const bots = withBots(mac, "mac");
    mac.getLastServerInfoMessage.mockReturnValue({
      serverId: "mac",
      permissions: DAEMON_PERMISSIONS,
    });
    const result = await run(request({ bots: true, serverId: "mac" }));
    expect(result).toMatchObject({ hosts: [{ bots: [{ agentId: "jett-chat" }] }] });
    expect(bots).not.toHaveBeenCalled();
  });
});
