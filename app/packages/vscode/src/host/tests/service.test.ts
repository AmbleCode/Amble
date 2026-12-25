import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  PaseoAgent,
  PaseoAgentHandle,
  PaseoAgentTimelineEvent,
  PaseoAgentTimelineRefetchOptions,
  PaseoAgentListOptions,
  PaseoAgentListResult,
  PaseoClient,
} from "@getpaseo/client";
import { createHostService, type HostServiceDependencies } from "../index";
import type { HostEvent, HostService } from "../../contracts";

// These adapter units inject their exact public SDK factory. Any unintended real
// SDK construction is a failure; SDK/transport integration has a separate owner.
vi.mock("@getpaseo/client", () => ({
  createPaseoClient: () => {
    throw new Error("Unexpected real SDK construction in adapter unit");
  },
}));

const connection = { url: "ws://127.0.0.1:43210/ws", password: "fixture-password" };
const services: HostService[] = [];
afterEach(async () => {
  await Promise.all(services.splice(0).map((s) => s.dispose()));
  vi.useRealTimers();
});
function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((a, b) => {
    resolve = a;
    reject = b;
  });
  return { promise, resolve, reject };
}
function agent(id = "agent-a"): PaseoAgent {
  return {
    id,
    workspaceId: "workspace-a",
    title: "Review",
    provider: "codex",
    cwd: "/fixture/workspace",
    model: "model-a",
    createdAt: "2026-10-05T12:00:00.000Z",
    updatedAt: "2026-10-05T12:00:00.000Z",
    lastUserMessageAt: null,
    status: "idle",
    capabilities: {
      supportsStreaming: true,
      supportsSessionPersistence: false,
      supportsDynamicModes: false,
      supportsMcpServers: false,
      supportsReasoningStream: false,
      supportsToolInvocations: true,
    },
    currentModeId: null,
    availableModes: [],
    persistence: null,
    labels: {},
    pendingPermissions: [],
  };
}
type TimelinePage = Awaited<ReturnType<PaseoAgentHandle["timeline"]["refetch"]>>;
type ClientFactory = NonNullable<HostServiceDependencies["createClient"]>;
function page(agentId = "agent-a", seq = 3, epoch = "epoch-a"): TimelinePage {
  return {
    requestId: "fixture-history-request",
    agentId,
    direction: "tail",
    projection: "projected",
    epoch,
    error: null,
    agent: agent(agentId),
    hasOlder: true,
    reset: false,
    staleCursor: false,
    gap: false,
    hasNewer: false,
    window: { minSeq: seq, maxSeq: seq, nextSeq: seq + 1 },
    startCursor: { epoch, seq },
    endCursor: { epoch, seq },
    entries: [
      {
        seqStart: seq,
        seqEnd: seq,
        provider: "codex",
        timestamp: "2026-10-05T12:00:00.000Z",
        sourceSeqRanges: [{ startSeq: seq, endSeq: seq }],
        collapsed: [],
        item: { type: "assistant_message", text: `Message ${seq}` },
      },
    ],
  };
}
function agentList(agents = [agent()], nextCursor: string | null = null): PaseoAgentListResult {
  return {
    requestId: "fixture-agent-list",
    entries: agents.map((snapshot) => ({
      agent: snapshot,
      project: {
        projectKey: "project-a",
        projectName: "Project",
        checkout: {
          cwd: "/fixture/workspace",
          isGit: false,
          currentBranch: null,
          remoteUrl: null,
          worktreeRoot: null,
          isPaseoOwnedWorktree: false,
          mainRepoRoot: null,
        },
      },
    })),
    pageInfo: { nextCursor, prevCursor: null, hasMore: nextCursor !== null },
  };
}
function fake() {
  let status = "connected";
  const stream = new Map<string, (e: PaseoAgentTimelineEvent) => void>();
  const removed = vi.fn();
  const updateRemoved = vi.fn();
  const handles = new Map<string, ReturnType<typeof handle>>();
  function handle(id: string) {
    const snapshot = agent(id);
    const timeline = {
      refetch: vi.fn(async (_options?: PaseoAgentTimelineRefetchOptions) => page(id)),
      subscribe: vi.fn((fn: (e: PaseoAgentTimelineEvent) => void) => {
        stream.set(id, fn);
        return Object.assign(
          () => {
            stream.delete(id);
            removed(id);
          },
          { ready: Promise.resolve() },
        );
      }),
    };
    return {
      id,
      timeline,
      current: vi.fn(() => snapshot),
      refresh: vi.fn(async () => ({ agent: snapshot })),
      subscribe: vi.fn(() => () => updateRemoved(id)),
      send: vi.fn(async () => {}),
      stop: vi.fn(async () => {}),
      thinkingUpdateSupported: false,
      setModel: vi.fn(async (value: string | null) => {
        snapshot.model = value;
      }),
      setMode: vi.fn(async (value: string) => {
        snapshot.currentModeId = value;
        return null;
      }),
      setThinkingOption: vi.fn(async (value: string | null) => {
        snapshot.thinkingOptionId = value;
        return null;
      }),
      respondToPermission: vi.fn(async () => {}),
    };
  }
  const ref = (id: string) => {
    if (!handles.has(id)) handles.set(id, handle(id));
    return handles.get(id)!;
  };
  const sdk = {
    connect: vi.fn(async () => {}),
    close: vi.fn(async () => {}),
    getConnectionState: () => ({ status }),
    projects: {
      list: vi.fn(async () => ({
        projects: [
          { projectId: "project-a", projectDisplayName: "Project", credential: "excluded" },
        ],
      })),
    },
    workspaces: {
      list: vi.fn(async () => ({
        entries: [
          {
            id: "workspace-a",
            projectId: "project-a",
            name: "Workspace",
            status: "done",
            workspaceDirectory: "excluded",
          },
          // A managed workspace belongs to no project.
          { id: "managed-a", projectId: null, name: "Managed", status: "done" },
        ],
        pageInfo: { nextCursor: null },
      })),
      ref: vi.fn(() => ({ agents: { create: vi.fn(async () => ref("created")) } })),
    },
    providers: {
      listAvailable: vi.fn(async () => ({ providers: [{ provider: "codex", available: true }] })),
      listModels: vi.fn(async () => ({
        models: [
          { id: "model-a", label: "Model A", metadata: { secret: "excluded" } },
          { id: "hidden", label: "Hidden", isSelectable: false },
        ],
      })),
    },
    agents: {
      ref: vi.fn(ref),
      list: vi.fn(async (_options?: PaseoAgentListOptions) => agentList()),
    },
  };
  return {
    sdk,
    ref,
    stream,
    removed,
    updateRemoved,
    setStatus: (value: string) => {
      status = value;
    },
    client: sdk as unknown as PaseoClient,
  };
}
async function setup(f = fake()) {
  const factory = vi.fn<ClientFactory>(() => f.client);
  const service = createHostService({ createClient: factory });
  services.push(service);
  const events: HostEvent[] = [];
  service.subscribe((e) => events.push(e));
  await service.connect(connection);
  return { ...f, service, events, factory };
}
const flush = async () => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
};
function lastTimeline(events: HostEvent[]) {
  for (let index = events.length - 1; index >= 0; index--) {
    const event = events[index];
    if (event.type === "timeline") return event;
  }
  return undefined;
}
function timelineHasSequence(event: HostEvent, epoch: string, seq: number): boolean {
  return (
    event.type === "timeline" &&
    event.timeline.epoch === epoch &&
    event.timeline.rows.some((row) => row.seq === seq)
  );
}

describe("authenticated companion host boundary", () => {
  it("passes explicit authentication, suppresses SDK logs, and reconnects with a new client lifetime", async () => {
    const { service, factory, sdk } = await setup();
    expect(factory.mock.calls[0][0]).toMatchObject({
      url: connection.url,
      password: connection.password,
      reconnect: { enabled: false },
    });
    await service.disconnect();
    expect(service.getState().status).toBe("disconnected");
    await service.reconnect();
    expect(factory).toHaveBeenCalledTimes(2);
    expect(sdk.close).toHaveBeenCalledTimes(1);
  });
  it.each([
    "http://localhost/ws",
    "ws://user:secret@localhost/ws",
    "ws://localhost/ws?token=secret",
    "ws://localhost/",
  ])("refuses invalid connection %s before transport creation", async (url) => {
    const factory = vi.fn();
    const service = createHostService({ createClient: factory });
    services.push(service);
    await expect(service.connect({ ...connection, url })).rejects.toMatchObject({
      code: "AMBLE_HOST_INVALID_CONNECTION",
    });
    expect(factory).not.toHaveBeenCalled();
  });
  it("requires authentication and never guesses a host", async () => {
    const service = createHostService();
    services.push(service);
    await expect(service.connect({ url: connection.url })).rejects.toMatchObject({
      code: "AMBLE_HOST_INVALID_CONNECTION",
    });
    await expect(service.reconnect()).rejects.toMatchObject({
      code: "AMBLE_HOST_INVALID_CONNECTION",
    });
  });
  it("connection validation preserves an existing connection and disposed denial wins first", async () => {
    const { service, factory, sdk } = await setup();
    await expect(service.connect({ url: "invalid" })).rejects.toMatchObject({
      code: "AMBLE_HOST_INVALID_CONNECTION",
    });
    expect(service.getState().status).toBe("connected");
    expect(factory).toHaveBeenCalledTimes(1);
    expect(sdk.close).not.toHaveBeenCalled();
    await service.dispose();
    await expect(service.connect({ url: "invalid" })).rejects.toMatchObject({
      code: "AMBLE_HOST_DISPOSED",
    });
  });
  it.each([0, 31, 127])("identifier control code %i is denied", async (code) => {
    const { service, sdk } = await setup();
    sdk.agents.list.mockResolvedValue(agentList([agent(`agent-${String.fromCharCode(code)}`)]));
    await expect(service.listAgents()).rejects.toMatchObject({ code: "AMBLE_HOST_INVALID_ID" });
  });
  it("identifier text at the control boundary and Unicode remains unchanged", async () => {
    const { service, sdk } = await setup();
    const id = "agent- ~é😀";
    sdk.agents.list.mockResolvedValue(agentList([agent(id)]));
    expect((await service.listAgents())[0].id).toBe(id);
  });
  it("passes admitted local identity to injected factory without fabricated password", async () => {
    const f = fake();
    const factory = vi.fn<ClientFactory>(() => f.client);
    const service = createHostService({ createClient: factory });
    services.push(service);
    const local = {
      home: "fixture-home",
      listen: "pipe://fixture",
      socketPath: "\\\\.\\pipe\\fixture",
    };
    await service.connect({ url: "ws://localhost/ws", local });
    expect(factory.mock.calls[0][0]).not.toHaveProperty("password");
    expect(factory.mock.calls[0][1]).toEqual({ url: "ws://localhost/ws", local });
  });
  it("refuses local network fallback and incomplete admission", async () => {
    const f = fake();
    const factory = vi.fn<ClientFactory>(() => f.client);
    const service = createHostService({ createClient: factory });
    services.push(service);
    for (const input of [
      { url: connection.url, local: { home: "x", listen: "pipe://x", socketPath: "x" } },
      { url: "ws://localhost/ws", local: { home: "", listen: "x", socketPath: "x" } },
    ]) {
      await expect(service.connect(input)).rejects.toMatchObject({
        code: "AMBLE_HOST_INVALID_CONNECTION",
      });
    }
    expect(factory).not.toHaveBeenCalled();
  });
  it("sanitizes connection denial without echoing password or endpoint", async () => {
    const f = fake();
    f.sdk.connect.mockRejectedValue(new Error(`${connection.password} ${connection.url}`));
    const service = createHostService({ createClient: () => f.client });
    services.push(service);
    await expect(service.connect(connection)).rejects.toMatchObject({
      code: "AMBLE_HOST_CONNECT_FAILED",
    });
    expect(service.getState().status).toBe("disconnected");
    expect(f.sdk.close).toHaveBeenCalledTimes(1);
  });
  it("late connect cannot replace the newer host", async () => {
    const first = fake(),
      second = fake();
    const pending = deferred<void>();
    first.sdk.connect.mockReturnValue(pending.promise);
    const factory = vi.fn().mockReturnValueOnce(first.client).mockReturnValueOnce(second.client);
    const service = createHostService({ createClient: factory });
    services.push(service);
    const old = service.connect(connection);
    await flush();
    const denied = expect(old).rejects.toMatchObject({ code: "AMBLE_HOST_STALE" });
    await service.connect({ ...connection, url: "ws://127.0.0.1:43211/ws" });
    pending.resolve();
    await denied;
    expect(service.getState().status).toBe("connected");
    expect(await service.listProjects()).toEqual([{ id: "project-a", name: "Project" }]);
  });
  it("disposal invalidates an in-flight connect and releases listeners", async () => {
    const f = fake();
    const pending = deferred<void>();
    f.sdk.connect.mockReturnValue(pending.promise);
    const service = createHostService({ createClient: () => f.client });
    services.push(service);
    const connecting = service.connect(connection);
    const denied = expect(connecting).rejects.toMatchObject({ code: "AMBLE_HOST_STALE" });
    await flush();
    await service.dispose();
    pending.resolve();
    await denied;
    expect(service.getState().status).toBe("disposed");
    await expect(service.listAgents()).rejects.toMatchObject({ code: "AMBLE_HOST_DISPOSED" });
  });
  it("projects, workspaces, providers and models exclude privileged fields", async () => {
    const { service } = await setup();
    expect(await service.listProjects()).toEqual([{ id: "project-a", name: "Project" }]);
    expect(await service.listWorkspaces("project-a")).toEqual([
      { id: "workspace-a", projectId: "project-a", name: "Workspace", status: "done" },
    ]);
    expect(await service.listWorkspaces()).toEqual([
      { id: "workspace-a", projectId: "project-a", name: "Workspace", status: "done" },
    ]);
    expect(await service.listProviders()).toEqual([{ id: "codex", available: true }]);
    expect(await service.listModels("codex")).toEqual([{ id: "model-a", label: "Model A" }]);
    await expect(service.listModels("invented")).rejects.toMatchObject({
      code: "AMBLE_HOST_INVALID_PROVIDER",
    });
  });
  it("paginates agents and filters to the exact workspace", async () => {
    const { service, sdk } = await setup();
    sdk.agents.list.mockResolvedValueOnce(agentList([agent("one")], "next"));
    sdk.agents.list.mockResolvedValueOnce(
      agentList([{ ...agent("other"), workspaceId: "workspace-b" }]),
    );
    expect((await service.listAgents("workspace-a")).map((a) => a.id)).toEqual(["one"]);
    expect(sdk.agents.list.mock.calls[1][0]).toMatchObject({ page: { cursor: "next" } });
  });
  it("late list results cannot reach a disconnected host", async () => {
    const { service, sdk } = await setup();
    const pending = deferred<Awaited<ReturnType<typeof sdk.projects.list>>>();
    sdk.projects.list.mockReturnValue(pending.promise);
    const result = service.listProjects();
    const denied = expect(result).rejects.toMatchObject({ code: "AMBLE_HOST_STALE" });
    await service.disconnect();
    pending.resolve({ projects: [] });
    await denied;
  });
  it("delegates create/send/stop through existing workspace and agent owners", async () => {
    const { service, sdk, ref } = await setup();
    expect(
      (
        await service.createAgent({
          workspaceId: "workspace-a",
          provider: "codex",
          model: "model-a",
          prompt: "Review",
        })
      ).id,
    ).toBe("created");
    expect(sdk.workspaces.ref).toHaveBeenCalledWith("workspace-a");
    await service.send("agent-a", "Hello");
    await service.stop("agent-a");
    expect(ref("agent-a").send).toHaveBeenCalledWith("Hello");
    expect(ref("agent-a").stop).toHaveBeenCalledTimes(1);
    await expect(
      service.createAgent({ workspaceId: "workspace-a", provider: "codex", model: "" }),
    ).rejects.toMatchObject({ code: "AMBLE_HOST_MODEL_REQUIRED" });
  });
  it("preserves host denial and never issues a fabricated permission response", async () => {
    const { service, ref } = await setup();
    const a = ref("agent-a");
    a.refresh.mockResolvedValue({
      agent: {
        ...agent(),
        pendingPermissions: [
          {
            id: "request",
            provider: "codex",
            name: "Tool",
            kind: "tool",
            actions: [{ id: "deny-once", label: "Reject", behavior: "deny" }],
          },
        ],
      },
    });
    await expect(service.respondToPermission("agent-a", "request", "allow")).rejects.toMatchObject({
      code: "AMBLE_HOST_INVALID_PERMISSION_ACTION",
    });
    expect(a.respondToPermission).not.toHaveBeenCalled();
    await service.respondToPermission("agent-a", "request", "deny-once");
    expect(a.respondToPermission).toHaveBeenCalledWith({
      requestId: "request",
      response: { behavior: "deny", selectedActionId: "deny-once" },
    });
    a.send.mockRejectedValue(new Error("permission denied fixture-password"));
    await expect(service.send("agent-a", "Test")).rejects.toMatchObject({
      code: "AMBLE_HOST_REQUEST_FAILED",
    });
  });
  it("opaque IDs survive password substring matches while human text is redacted", async () => {
    const { service, sdk } = await setup();
    sdk.agents.list.mockResolvedValue(
      agentList([
        {
          ...agent("fixture-password-id"),
          title: "fixture-password token=source-discussion",
        },
      ]),
    );
    const result = await service.listAgents();
    expect(result[0].id).toBe("fixture-password-id");
    expect(result[0].name).toBe("[redacted] token=source-discussion");
  });
  it("selection changes dispose both subscriptions and reject late history", async () => {
    const { service, ref, removed, updateRemoved, events } = await setup();
    const pending = deferred<ReturnType<typeof page>>();
    ref("agent-a").timeline.refetch.mockReturnValue(pending.promise);
    const first = service.selectAgent("agent-a");
    const denied = expect(first).rejects.toMatchObject({ code: "AMBLE_HOST_STALE" });
    await flush();
    await service.selectAgent("agent-b");
    pending.resolve(page("agent-a"));
    await denied;
    expect(removed).toHaveBeenCalledWith("agent-a");
    expect(updateRemoved).toHaveBeenCalledWith("agent-a");
    expect(lastTimeline(events)).toMatchObject({
      timeline: { agentId: "agent-b" },
    });
  });
  it("live refresh deduplicates rows, retains older history and resets on replacement", async () => {
    const { service, ref, stream, events } = await setup();
    const handle = ref("agent-a");
    await service.selectAgent("agent-a");
    handle.timeline.refetch.mockResolvedValueOnce(page("agent-a", 1));
    expect((await service.loadOlderHistory()).rows.map((r) => r.seq)).toEqual([1, 3]);
    handle.timeline.refetch.mockResolvedValueOnce(page("agent-a", 3));
    stream.get("agent-a")!({
      agentId: "agent-a",
      event: { type: "subscription_restored" },
      subscriptionId: "s",
    });
    await flush();
    expect(lastTimeline(events)).toMatchObject({
      timeline: { rows: [{ seq: 1 }, { seq: 3 }] },
    });
    handle.timeline.refetch.mockResolvedValueOnce(page("agent-a", 8, "epoch-b"));
    stream.get("agent-a")!({
      agentId: "agent-a",
      event: { type: "replacement", epoch: "epoch-b" },
    });
    await flush();
    expect(lastTimeline(events)).toMatchObject({
      timeline: { epoch: "epoch-b", rows: [{ seq: 8 }] },
    });
  });
  it.each(["tail-first", "older-first"])(
    "concurrent tail refresh and older history suppress deliberate stale errors (%s)",
    async (order) => {
      const { service, ref, stream, events, removed } = await setup();
      const handle = ref("agent-a");
      await service.selectAgent("agent-a");
      const tail = deferred<ReturnType<typeof page>>();
      const older = deferred<ReturnType<typeof page>>();
      handle.timeline.refetch.mockReturnValueOnce(tail.promise).mockReturnValueOnce(older.promise);
      const restored: PaseoAgentTimelineEvent = {
        agentId: "agent-a",
        event: { type: "subscription_restored" },
        subscriptionId: "s",
      };
      stream.get("agent-a")!(restored);
      await flush();
      const loadingOlder = service.loadOlderHistory();
      expect(handle.timeline.refetch.mock.calls.at(-1)?.[0]).toMatchObject({ direction: "before" });
      if (order === "tail-first") {
        tail.resolve(page("agent-a", 4));
        await flush();
      }
      older.resolve(page("agent-a", 1));
      expect((await loadingOlder).rows.map((row) => row.seq)).toEqual([1, 3]);
      if (order === "older-first") tail.resolve(page("agent-a", 4));
      await flush();
      expect(events.filter((event) => event.type === "error")).toEqual([]);
      expect(removed).not.toHaveBeenCalled();
      expect(service.getState().status).toBe("connected");
      expect(lastTimeline(events)).toMatchObject({
        timeline: { rows: [{ seq: 1 }, { seq: 3 }] },
      });
      // The fenced refresh must release its in-flight flag so later live updates work.
      handle.timeline.refetch.mockResolvedValueOnce(page("agent-a", 4));
      stream.get("agent-a")!(restored);
      await flush();
      expect(lastTimeline(events)).toMatchObject({
        timeline: { rows: [{ seq: 1 }, { seq: 3 }, { seq: 4 }] },
      });
    },
  );
  it("genuine live history failures still emit the safe history error", async () => {
    const { service, ref, stream, events } = await setup();
    await service.selectAgent("agent-a");
    ref("agent-a").timeline.refetch.mockRejectedValueOnce(
      new Error("fixture-password private detail"),
    );
    stream.get("agent-a")!({
      agentId: "agent-a",
      event: { type: "subscription_restored" },
      subscriptionId: "s",
    });
    await flush();
    expect(events.filter((event) => event.type === "error")).toEqual([
      {
        type: "error",
        code: "AMBLE_HOST_HISTORY_FAILED",
        message: "History could not refresh. Check access and reconnect.",
      },
    ]);
    expect(JSON.stringify(events)).not.toContain("fixture-password");
  });
  it("timeline denial terminates selection without leaking raw error", async () => {
    const { service, stream, events, removed } = await setup();
    await service.selectAgent("agent-a");
    stream.get("agent-a")!({
      agentId: "agent-a",
      event: { type: "error", error: "fixture-password private path" },
    });
    expect(removed).toHaveBeenCalledWith("agent-a");
    expect(JSON.stringify(events)).not.toContain("fixture-password");
    expect(events.at(-1)).toMatchObject({ type: "error", code: "AMBLE_HOST_TIMELINE_DENIED" });
  });
  it("connection loss emits disconnected and stops owned timers/subscriptions", async () => {
    vi.useFakeTimers();
    const { service, setStatus, events, removed } = await setup();
    await service.selectAgent("agent-a");
    setStatus("disconnected");
    await vi.advanceTimersByTimeAsync(1000);
    expect(events.at(-1)).toMatchObject({ type: "state", state: { status: "disconnected" } });
    expect(removed).toHaveBeenCalledWith("agent-a");
    expect(vi.getTimerCount()).toBe(0);
    await expect(service.send("agent-a", "Hello")).rejects.toMatchObject({
      code: "AMBLE_HOST_DISCONNECTED",
    });
  });
  it("dispose ignores retained stream callbacks and is idempotent", async () => {
    const { service, stream, events, sdk } = await setup();
    await service.selectAgent("agent-a");
    const late = stream.get("agent-a")!;
    await service.dispose();
    const count = events.length;
    late({ agentId: "agent-a", event: { type: "subscription_restored" }, subscriptionId: "s" });
    await service.dispose();
    expect(events).toHaveLength(count);
    expect(sdk.close).toHaveBeenCalledTimes(1);
  });
  it("transport loss during a request rejects its reply before the watcher ticks", async () => {
    const { service, sdk, setStatus } = await setup();
    const pending = deferred<Awaited<ReturnType<typeof sdk.projects.list>>>();
    sdk.projects.list.mockReturnValue(pending.promise);
    const result = service.listProjects();
    const denied = expect(result).rejects.toMatchObject({ code: "AMBLE_HOST_STALE" });
    setStatus("disconnected");
    pending.resolve({ projects: [] });
    await denied;
    expect(service.getState().status).toBe("disconnected");
  });
  it("permission refreshed after disconnect cannot cause a write", async () => {
    const { service, ref } = await setup();
    const handle = ref("agent-a");
    const pending = deferred<Awaited<ReturnType<typeof handle.refresh>>>();
    handle.refresh.mockReturnValue(pending.promise);
    const result = service.respondToPermission("agent-a", "request", "approve");
    const denied = expect(result).rejects.toMatchObject({ code: "AMBLE_HOST_STALE" });
    await service.disconnect();
    pending.resolve({
      agent: {
        ...agent(),
        pendingPermissions: [
          {
            id: "request",
            provider: "codex",
            kind: "tool",
            name: "Tool",
            actions: [{ id: "approve", label: "Approve", behavior: "allow" }],
          },
        ],
      },
    });
    await denied;
    expect(handle.respondToPermission).not.toHaveBeenCalled();
  });
  it("stream establishment denial releases both local observations", async () => {
    const { service, ref, removed, updateRemoved } = await setup();
    const handle = ref("agent-a");
    const unsubscribe = () => removed("agent-a");
    handle.timeline.subscribe.mockImplementation(() =>
      Object.assign(unsubscribe, {
        ready: Promise.reject(new Error("fixture-password")),
      }),
    );
    await expect(service.selectAgent("agent-a")).rejects.toMatchObject({
      code: "AMBLE_HOST_HISTORY_FAILED",
    });
    expect(removed).toHaveBeenCalledWith("agent-a");
    expect(updateRemoved).toHaveBeenCalledWith("agent-a");
  });
  it("repeated directory cursors fail rather than looping forever", async () => {
    const { service, sdk } = await setup();
    sdk.agents.list.mockResolvedValue(agentList([], "same"));
    await expect(service.listAgents()).rejects.toMatchObject({ code: "AMBLE_HOST_REQUEST_FAILED" });
    expect(sdk.agents.list).toHaveBeenCalledTimes(2);
  });
  it("history errors never expose host-provided messages", async () => {
    const { service, ref, events } = await setup();
    ref("agent-a").timeline.refetch.mockResolvedValue({
      ...page(),
      error: "fixture-password file contents",
    });
    await expect(service.selectAgent("agent-a")).rejects.toMatchObject({
      code: "AMBLE_HOST_HISTORY_FAILED",
    });
    expect(JSON.stringify(events)).not.toContain("fixture-password");
  });
  it("late stream refresh cannot overwrite a replacement epoch", async () => {
    const { service, ref, stream, events } = await setup();
    const handle = ref("agent-a");
    await service.selectAgent("agent-a");
    const pending = deferred<ReturnType<typeof page>>();
    handle.timeline.refetch
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValueOnce(page("agent-a", 9, "epoch-new"));
    const restored = {
      agentId: "agent-a",
      event: { type: "subscription_restored" },
      subscriptionId: "s",
    } as PaseoAgentTimelineEvent;
    stream.get("agent-a")!(restored);
    await flush();
    stream.get("agent-a")!({
      agentId: "agent-a",
      event: { type: "replacement", epoch: "epoch-new" },
    });
    pending.resolve(page("agent-a", 4));
    await flush();
    await flush();
    expect(lastTimeline(events)).toMatchObject({
      timeline: { epoch: "epoch-new", rows: [{ seq: 9 }] },
    });
    expect(events.filter((event) => timelineHasSequence(event, "epoch-a", 4))).toEqual([]);
  });
  it("live events during initial history queue a refresh without ending selection", async () => {
    const { service, ref, stream, events, removed } = await setup();
    const handle = ref("agent-a");
    const pending = deferred<ReturnType<typeof page>>();
    handle.timeline.refetch
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValueOnce(page("agent-a", 4));
    const initial = service.selectAgent("agent-a");
    await flush();
    stream.get("agent-a")!({
      agentId: "agent-a",
      event: { type: "subscription_restored" },
      subscriptionId: "s",
    });
    expect(handle.timeline.refetch).toHaveBeenCalledTimes(1);
    pending.resolve(page("agent-a", 3));
    await initial;
    await flush();
    expect(handle.timeline.refetch).toHaveBeenCalledTimes(2);
    expect(removed).not.toHaveBeenCalled();
    expect(lastTimeline(events)).toMatchObject({
      timeline: { rows: [{ seq: 3 }, { seq: 4 }] },
    });
  });
  it("epoch replacement during initial history discards the old page and keeps the selection", async () => {
    const { service, ref, stream, events, removed } = await setup();
    const handle = ref("agent-a");
    const pending = deferred<ReturnType<typeof page>>();
    handle.timeline.refetch
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValue(page("agent-a", 7, "epoch-new"));
    const initial = service.selectAgent("agent-a");
    await flush();
    stream.get("agent-a")!({
      agentId: "agent-a",
      event: { type: "replacement", epoch: "epoch-new" },
    });
    pending.resolve(page());
    expect(await initial).toMatchObject({ epoch: "epoch-new" });
    await flush();
    expect(removed).not.toHaveBeenCalled();
    expect(
      events.filter(
        (e) => e.type === "timeline" && e.timeline.epoch === "epoch-a" && e.timeline.rows.length,
      ),
    ).toEqual([]);
  });
});

it("agent model projection uses the host runtime model and keeps unknown distinct", async () => {
  const f = await setup();
  const first = agent();
  first.runtimeInfo = { provider: "codex", sessionId: null, model: "actual-model" };
  const unknown = { ...agent("unknown"), model: null };
  f.sdk.agents.list.mockResolvedValue(agentList([first, unknown]));
  const rows = await f.service.listAgents();
  expect(rows[0]).toMatchObject({ model: "actual-model", modelUpdateSupported: true });
  expect(rows[1]).toMatchObject({ model: null, modelUpdateSupported: true });
});

it("runtime settings use the selected public handle and refresh host-confirmed values", async () => {
  const f = await setup();
  const target = f.ref("agent-a");
  target.current().capabilities.supportsDynamicModes = true;
  target.current().availableModes = [{ id: "plan", label: "Plan" }];
  target.thinkingUpdateSupported = true;
  vi.mocked(f.client.providers.listModels).mockResolvedValue({
    requestId: "settings-catalog",
    provider: "codex",
    fetchedAt: "2026-10-19T00:00:00Z",
    models: [
      {
        provider: "codex",
        id: "model-b",
        label: "Model B",
        thinkingOptions: [{ id: "high", label: "High" }],
      },
    ],
  });
  await f.service.selectAgent("agent-a");
  expect(
    await f.service.updateAgentSetting!("agent-a", { setting: "model", value: "model-b" }),
  ).toMatchObject({ model: "model-b" });
  expect(
    await f.service.updateAgentSetting!("agent-a", { setting: "mode", value: "plan" }),
  ).toMatchObject({ currentModeId: "plan" });
  expect(
    await f.service.updateAgentSetting!("agent-a", { setting: "thinking", value: "high" }),
  ).toMatchObject({ thinkingOptionId: "high" });
  expect(target.setModel).toHaveBeenCalledExactlyOnceWith("model-b");
  expect(target.setMode).toHaveBeenCalledExactlyOnceWith("plan");
  expect(target.setThinkingOption).toHaveBeenCalledExactlyOnceWith("high");
  expect(f.sdk.workspaces.ref).not.toHaveBeenCalled();
});

it("runtime settings deny wrong selections, archived agents, old thinking hosts and unadvertised modes/options", async () => {
  const f = await setup();
  const target = f.ref("agent-a");
  await f.service.selectAgent("agent-a");
  await expect(
    f.service.updateAgentSetting!("other", { setting: "model", value: "model-b" }),
  ).rejects.toMatchObject({ code: "AMBLE_HOST_STALE" });
  await expect(
    f.service.updateAgentSetting!("agent-a", { setting: "thinking", value: null }),
  ).rejects.toMatchObject({ code: "DAEMON_UPDATE_REQUIRED" });
  await expect(
    f.service.updateAgentSetting!("agent-a", { setting: "mode", value: "invented" }),
  ).rejects.toMatchObject({ code: "AMBLE_HOST_INVALID_SETTING" });
  target.thinkingUpdateSupported = true;
  await expect(
    f.service.updateAgentSetting!("agent-a", { setting: "thinking", value: "invented" }),
  ).rejects.toMatchObject({ code: "AMBLE_HOST_INVALID_SETTING" });
  target.current().archivedAt = "2026-10-19T00:00:00Z";
  await expect(
    f.service.updateAgentSetting!("agent-a", { setting: "model", value: "model-b" }),
  ).rejects.toMatchObject({ code: "AMBLE_HOST_AGENT_READ_ONLY" });
  expect(target.setModel).not.toHaveBeenCalled();
  expect(target.setMode).not.toHaveBeenCalled();
  expect(target.setThinkingOption).not.toHaveBeenCalled();
});

it("a selection change during runtime refresh prevents any setting write", async () => {
  const f = await setup();
  await f.service.selectAgent("agent-a");
  const target = f.ref("agent-a");
  const pending = deferred<{ agent: PaseoAgent }>();
  target.refresh.mockReturnValueOnce(pending.promise);
  const write = f.service.updateAgentSetting!("agent-a", { setting: "model", value: "model-b" });
  const denied = expect(write).rejects.toMatchObject({ code: "AMBLE_HOST_STALE" });
  await f.service.selectAgent("other");
  pending.resolve({ agent: target.current() });
  await denied;
  expect(target.setModel).not.toHaveBeenCalled();
});

it("runtime writes recheck workspace trust after refresh and reject mismatched returned agents", async () => {
  const f = fake();
  let trusted = true;
  const service = createHostService({ createClient: () => f.client, isTrusted: () => trusted });
  services.push(service);
  await service.connect(connection);
  await service.selectAgent("agent-a");
  const target = f.ref("agent-a");
  target.refresh.mockImplementationOnce(async () => {
    trusted = false;
    return { agent: target.current() };
  });
  await expect(
    service.updateAgentSetting!("agent-a", { setting: "model", value: "model-b" }),
  ).rejects.toMatchObject({ code: "AMBLE_HOST_UNTRUSTED" });
  trusted = true;
  target.refresh.mockResolvedValueOnce({ agent: agent("wrong-agent") });
  await expect(
    service.updateAgentSetting!("agent-a", { setting: "model", value: "model-b" }),
  ).rejects.toMatchObject({ code: "AMBLE_HOST_STALE" });
  expect(target.setModel).not.toHaveBeenCalled();
});

it("changing agents during thinking catalog discovery prevents the old agent write", async () => {
  const f = await setup();
  await f.service.selectAgent("agent-a");
  const target = f.ref("agent-a");
  target.thinkingUpdateSupported = true;
  const catalog = deferred<Awaited<ReturnType<PaseoClient["providers"]["listModels"]>>>();
  let entered!: () => void;
  const started = new Promise<void>((resolve) => {
    entered = resolve;
  });
  vi.mocked(f.client.providers.listModels).mockImplementationOnce(() => {
    entered();
    return catalog.promise;
  });
  const write = f.service.updateAgentSetting!("agent-a", { setting: "thinking", value: "high" });
  const denied = expect(write).rejects.toMatchObject({ code: "AMBLE_HOST_STALE" });
  await started;
  await f.service.selectAgent("other");
  catalog.resolve({
    requestId: "late",
    provider: "codex",
    fetchedAt: "2026-10-19T00:00:00Z",
    models: [],
  });
  await denied;
  expect(target.setThinkingOption).not.toHaveBeenCalled();
});

it("a replacement connection during refresh prevents writes to the retired host", async () => {
  const f = await setup();
  await f.service.selectAgent("agent-a");
  const target = f.ref("agent-a");
  const pending = deferred<{ agent: PaseoAgent }>();
  target.refresh.mockReturnValueOnce(pending.promise);
  const write = f.service.updateAgentSetting!("agent-a", { setting: "model", value: "custom-id" });
  const denied = expect(write).rejects.toMatchObject({ code: "AMBLE_HOST_STALE" });
  await f.service.connect({ url: "wss://different-host/ws", password: "other-password" });
  pending.resolve({ agent: target.current() });
  await denied;
  expect(target.setModel).not.toHaveBeenCalled();
});

it("provider model rejection and failed confirmation never fabricate a successful setting", async () => {
  const f = await setup();
  await f.service.selectAgent("agent-a");
  f.events.length = 0;
  const target = f.ref("agent-a");
  target.setModel.mockRejectedValueOnce(new Error("private provider error /private/config"));
  await expect(
    f.service.updateAgentSetting!("agent-a", { setting: "model", value: "custom-id" }),
  ).rejects.toMatchObject({
    code: "AMBLE_HOST_REQUEST_FAILED",
    message: "The host could not complete this request. Check connection and access.",
  });
  expect(target.setModel).toHaveBeenCalledExactlyOnceWith("custom-id");
  expect(f.events.some((event) => event.type === "agent")).toBe(false);
  target.refresh
    .mockResolvedValueOnce({ agent: target.current() })
    .mockRejectedValueOnce(new Error("confirmation unavailable"));
  await expect(
    f.service.updateAgentSetting!("agent-a", { setting: "model", value: "custom-id" }),
  ).rejects.toMatchObject({ code: "AMBLE_HOST_REQUEST_FAILED" });
  expect(target.setModel).toHaveBeenCalledTimes(2);
  expect(f.events.some((event) => event.type === "agent")).toBe(false);
  expect(JSON.stringify(f.events)).not.toContain("private provider error");
});

it("unavailable host providers cannot enumerate models", async () => {
  const f = await setup();
  f.sdk.providers.listAvailable.mockResolvedValue({
    providers: [{ provider: "codex", available: false }],
  });
  await expect(f.service.listModels("codex")).rejects.toMatchObject({
    code: "AMBLE_HOST_INVALID_PROVIDER",
  });
  expect(f.sdk.providers.listModels).not.toHaveBeenCalled();
});

it("explicit undefined and null local/admitted input cannot borrow password authority", async () => {
  const f = fake();
  const createClient = vi.fn(() => f.client);
  const service = createHostService({ createClient });
  services.push(service);
  for (const field of ["local", "admitted"])
    for (const value of [undefined, null]) {
      await expect(service.connect({ ...connection, [field]: value })).rejects.toMatchObject({
        code: "AMBLE_HOST_INVALID_CONNECTION",
      });
    }
  expect(createClient).not.toHaveBeenCalled();
});

it("worker limit writes fail without explicit public capability even if saved config has a value", async () => {
  const f = await setup();
  await expect(f.service.updateOrchestration!({ maxWorkers: 4 })).rejects.toMatchObject({
    code: "AMBLE_HOST_CAPABILITY_UNAVAILABLE",
  });
});
