import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { expect, onTestFailed, onTestFinished, test, vi } from "vitest";
import {
  SongResponsibilitiesResultSchema,
  type SongResponsibility,
} from "@getpaseo/protocol/song-responsibilities";
import { AgentManager } from "../../../../server/agent/agent-manager.js";
import { AgentStorage } from "../../../../server/agent/agent-storage.js";
import { AgentDurableTimelineStore } from "../../../../server/agent/agent-durable-timeline-store.js";
import type { PaseoToolDefinition, PaseoToolResult } from "../../../../server/agent/tools/types.js";
import { createPaseoToolCatalog } from "../../../../server/agent/tools/paseo-tools.js";
import { ScheduleService } from "../../../../server/schedule/service.js";
import { ScheduleStore } from "../../../../server/schedule/store.js";
import { scheduleRunClientMessageId } from "../../../../server/schedule/live-run-cancellation.js";
import { createTestAgentClient } from "../../../../server/test-utils/fake-agent-client.js";
import { createProviderSnapshotManagerStub } from "../../../../server/test-utils/session-stubs.js";
import {
  FileBackedProjectRegistry,
  FileBackedWorkspaceRegistry,
} from "../../../../server/workspace-registry.js";
import { createTestLogger } from "../../../../test-utils/test-logger.js";
import { FileBotsPagesPersistence, BotsPagesService } from "../pages/index.js";
import { FileBotsRuntimePersistence, BotsRuntimeService } from "../runtime/index.js";
import {
  FileBotsResponsibilityPersistence,
  assertBotsResponsibilityToolDispatch,
  registerBotsResponsibilityToolsInScope,
} from "../responsibilities/index.js";
import { createBotsResponsibilityDelivery } from "../responsibility-updates/index.js";
import { durableLocalOwnerTurn } from "../../agent-local-owner-admission/index.js";
import type { BotsOwnerAccess } from "../session/index.js";
import { createBotsResponsibilitiesHost } from "./index.js";
import { FileBotsConnectionsPersistence, BotsConnectionsService } from "../connections/index.js";

/** Offline integration: real host owners and private stores, scripted client only.
 * Source-enabled cases use a scripted transport, never an external account.
 * No scheduler start(), daemon, listener or provider transport. */
async function integrationFixture(localOwner = false, connectedSources = false) {
  const home = await mkdtemp(join(tmpdir(), "amble-song-host-integration-"));
  const logger = createTestLogger();
  const cwd = join(home, "workspace");
  await mkdir(cwd);
  const timeline = new AgentDurableTimelineStore(join(home, "timeline.sqlite"));
  let host: Awaited<ReturnType<typeof createBotsResponsibilitiesHost>> | undefined;
  let schedules: ScheduleService | undefined;
  let delivery: ReturnType<typeof createBotsResponsibilityDelivery> | undefined;
  let runtime: BotsRuntimeService | undefined;
  let pages: BotsPagesService | undefined;
  let connections: BotsConnectionsService | undefined;
  let snapshotText = "reviewed snapshot one";
  const sourceCalls = vi.fn();
  let beforeCompletion: () => Promise<void> = async () => {};
  let closing = false;
  const pending = new Set<Promise<unknown>>();
  const stages: string[] = [];
  const mark = (stage: string) => {
    stages.push(stage);
    if (stages.length > 24) stages.shift();
  };
  const observe = async <T>(stage: string, operation: () => Promise<T>): Promise<T> => {
    mark(stage);
    const result = await operation();
    mark(`${stage}.done`);
    return result;
  };
  const track = <T>(operation: Promise<T>): Promise<T> => {
    pending.add(operation);
    void operation.then(
      () => pending.delete(operation),
      () => pending.delete(operation),
    );
    return operation;
  };
  const scriptFailures: unknown[] = [];
  const starts = vi.fn();
  const attention: string[] = [];
  const announced = new Map<string, number | null>();
  const storage = new AgentStorage(join(home, "agents"), logger);
  const manager = new AgentManager({
    clients: {
      claude: createTestAgentClient("claude", {
        onStartTurn: starts,
        beforeTurnComplete: async () => {
          if (closing) return;
          mark("client.beforeCompletion");
          // Always let the scripted terminal settle; assertions below expose a
          // failed report without orphaning the real scheduler's iterator.
          try {
            await track(beforeCompletion());
            mark("client.beforeCompletion.done");
          } catch (error) {
            scriptFailures.push(error);
          }
        },
      }),
    },
    registry: storage,
    durableTimelineStore: timeline,
    logger,
    onAgentAttention: (event) => {
      // The manager announces an unread finish again each time the agent finishes while it is
      // still unread; the notifier tells the person once per unread finish (its timestamp).
      // Count what the person is told: a repeat of the same unread finish is not a new one.
      const at = event.attentionTimestamp?.getTime() ?? null;
      if (event.reason === "finished" && at !== null && announced.get(event.agentId) === at) return;
      announced.set(event.agentId, at);
      attention.push(event.reason);
    },
  });
  onTestFailed(() => {
    console.error("SONG_HOST_INTEGRATION_STAGE", {
      stages,
      starts: starts.mock.calls.length,
      pending: pending.size,
      agents: manager.listAgents().map((agent) => ({
        id: agent.id,
        lifecycle: agent.lifecycle,
        foreground: manager.getCurrentForegroundRun(agent.id),
        inFlight: manager.hasInFlightRun(agent.id),
        pendingPermissions: agent.pendingPermissions.size,
      })),
      scriptFailures: scriptFailures.map((error) =>
        error instanceof Error ? error.message : String(error),
      ),
    });
  });
  onTestFinished(async () => {
    closing = true;
    host?.dispose();
    delivery?.dispose();
    runtime?.dispose();
    connections?.dispose();
    pages?.dispose();
    await schedules?.stop();
    for (const agent of manager.listAgents())
      if (manager.hasInFlightRun(agent.id)) await manager.cancelAgentRun(agent.id);
    manager.prepareForShutdown();
    for (const agent of manager.listAgents()) await manager.closeAgent(agent.id);
    // stop() closes schedule attempts; it does not await their final store writes.
    // Keep the disposable home until every tracked tick/run/hook has settled.
    let drainTimer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        Promise.allSettled(pending),
        new Promise<never>((_resolve, reject) => {
          drainTimer = setTimeout(
            () => reject(new Error(`Fixture work did not drain; retained ${home}`)),
            2000,
          );
        }),
      ]);
    } finally {
      clearTimeout(drainTimer);
    }
    await manager.flushForShutdown();
    await storage.flush();
    timeline.close();
    if (
      dirname(home) !== resolve(tmpdir()) ||
      !basename(home).startsWith("amble-song-host-integration-")
    )
      throw new Error("Invalid temporary integration target");
    await rm(home, { recursive: true, force: true });
  });
  const timestamp = new Date().toISOString();
  const workspaces = new FileBackedWorkspaceRegistry(join(home, "workspaces.json"), logger);
  const projects = new FileBackedProjectRegistry(join(home, "projects.json"), logger);
  await workspaces.initialize();
  await projects.initialize();
  await projects.upsert({
    projectId: "project",
    rootPath: cwd,
    kind: "non_git",
    displayName: "Offline integration",
    projectKey: null,
    customName: null,
    customIconRevision: null,
    createdAt: timestamp,
    updatedAt: timestamp,
    archivedAt: null,
  });
  await workspaces.upsert({
    workspaceId: "workspace",
    projectId: "project",
    cwd,
    kind: "directory",
    displayName: "Offline integration",
    title: null,
    branch: null,
    baseBranch: null,
    createdAt: timestamp,
    updatedAt: timestamp,
    archivedAt: null,
  });
  const agent = await manager.createAgent(
    { provider: "claude", model: "haiku", cwd, modeId: "bypassPermissions" },
    undefined,
    {
      workspaceId: "workspace",
      owner: localOwner ? undefined : { kind: "device", principalId: "original-device" },
    },
  );
  await manager.flush();
  const owner: BotsOwnerAccess = {
    ownerId: "owner",
    actor: "owner",
    callerId: "reviewing-local-owner",
    authorize: async () => true,
    authorizeAgent: async (id) => id === agent.id,
    current: () => true,
    sourceRulesSupported: true,
  };
  pages = new BotsPagesService({ persistence: new FileBotsPagesPersistence(join(home, "pages")) });
  if (connectedSources)
    await pages.execute(owner, {
      action: "link_space",
      spaceId: "source-space",
      name: "Snapshot checks",
      description: "",
    });
  await pages.execute(owner, {
    action: "bind_agent",
    agentId: agent.id,
    dotId: "dot",
    spaceIds: connectedSources ? ["source-space"] : [],
    defaultSpaceId: connectedSources ? "source-space" : null,
    mode: "read",
    expectedRevision: 0,
  });
  runtime = new BotsRuntimeService({
    persistence: new FileBotsRuntimePersistence(join(home, "runtime")),
    isSongAgent: async (_ownerId, id) => id === agent.id,
  });
  await runtime.enrollAgent(owner, agent.id, "dot");
  let now = new Date();
  const noCreation = async (): Promise<never> => {
    throw new Error("Existing target must not create an agent or workspace");
  };
  schedules = new ScheduleService({
    paseoHome: home,
    logger,
    agentManager: manager,
    agentStorage: storage,
    createAgent: noCreation,
    createDirectoryWorkspace: noCreation,
    createPaseoWorktreeWorkspace: noCreation,
    archiveWorkspace: noCreation,
    now: () => now,
  });
  delivery = createBotsResponsibilityDelivery({
    loaded: (id) => !!manager.getAgent(id),
    loadStoredHistory: (id) => manager.loadStoredAgentHistory(id),
    readCommitted: async (id) =>
      (await observe("delivery.readCommitted", () => manager.readCommittedTimeline(id))).rows,
    append: (id, item) => observe("delivery.append", () => manager.appendTimelineItem(id, item)),
    attention: (id, input) =>
      observe("delivery.attention", () => manager.raiseSongResponsibilityAttention(id, input)),
  });
  const noSource = vi.fn(async () => {
    throw new Error("Source-free task must not use Connections authority");
  });
  const principal = vi.fn((id: string) => {
    if (id !== "original-device") throw new Error("OWNER_CREDENTIAL_DENIED");
    return { permissions: ["daemon.manage", "automation.manage", "workspace.write"] };
  });
  const sourceTarget = { agentId: agent.id, dotId: "dot", workspaceId: "workspace" };
  let source: import("@getpaseo/protocol/song-connections").SongConnectionMonitorSource | undefined;
  if (connectedSources) {
    // Scripted source transport and native attestation. These are test ports,
    // not evidence of a configured external account or a real provider adapter.
    connections = new BotsConnectionsService({
      persistence: new FileBotsConnectionsPersistence(join(home, "connections")),
      registrySnapshot: () => ({
        revision: "fixture-registry",
        servers: {
          snapshots: {
            type: "http",
            url: "https://fixture.invalid/mcp",
            headers: { Authorization: "Bearer fixture-only" },
          },
        },
      }),
      authorizeAgent: async (id) => id === agent.id,
      getBinding: async (_owner, id) => {
        const result = await pages!.execute(owner, { action: "list_bindings" });
        const binding =
          result.type === "bindings" ? result.bindings.find((row) => row.agentId === id) : null;
        return binding
          ? { ...sourceTarget, revision: binding.revision, spaceIds: binding.spaceIds }
          : null;
      },
      nativeMcpSuppressed: () => true,
      prelaunchMcpQualified: () => true,
      cancelAgentRun: async (id) => {
        await manager.cancelAgentRun(id);
      },
      monitorContext: async (id) => (host ? host.monitorContext(id) : null),
      discover: async () => ({
        partial: false,
        tools: [
          {
            name: "read",
            inputSchema: {
              type: "object",
              properties: { query: { type: "string" } },
              required: ["query"],
              additionalProperties: false,
            },
          },
        ],
      }),
      call: async (_config, _tool, args, check, signal, authorize) => {
        if (signal.aborted) throw new Error("fixture aborted");
        const proof = await authorize?.();
        if (proof) proof();
        check();
        sourceCalls(args);
        return { text: snapshotText, isError: false, truncated: false, contentKinds: ["text"] };
      },
    });
    const access = {
      ownerId: "owner",
      actor: "owner" as const,
      callerId: owner.callerId,
      authorize: owner.authorize,
    };
    await connections.reserveManagedAgent(
      { ...access, authorizePreparedWorkspace: async () => true },
      sourceTarget,
    );
    await connections.enrollManagedAgent(access, {
      ...sourceTarget,
      pageBindingRevision: 1,
      connectedApps: true,
    });
    await connections.execute(access, {
      action: "set_global",
      target: sourceTarget,
      expectedRevision: 0,
      enabled: true,
    });
    await connections.execute(access, {
      action: "refresh_catalog",
      target: sourceTarget,
      serverName: "snapshots",
      expectedRevision: 0,
    });
    await connections.execute(access, {
      action: "set_server",
      target: sourceTarget,
      serverName: "snapshots",
      expectedRevision: 1,
      enabled: true,
    });
    await connections.execute(access, {
      action: "set_tool",
      target: sourceTarget,
      serverName: "snapshots",
      toolName: "read",
      expectedRevision: 2,
      enabled: true,
      requiresApproval: false,
    });
    const catalog = await connections.execute(access, {
      action: "read_catalog",
      target: sourceTarget,
      serverName: "snapshots",
    });
    if (catalog.type !== "catalog") throw new Error("fixture catalog");
    const captured = await connections.execute(access, {
      action: "capture_monitor_source",
      target: sourceTarget,
      serverName: "snapshots",
      operation: { kind: "tool", name: "read", arguments: { query: "reviewed fixed query" } },
      expectedCatalogRevision: catalog.catalog.revision,
      expectedConfigRevision: catalog.catalog.configRevision,
      expiresAt: Date.now() + 3_600_000,
    });
    if (captured.type !== "monitor-source") throw new Error("fixture source");
    source = captured.source;
  }
  host = await createBotsResponsibilitiesHost({
    serverId: "host",
    directory: join(home, "responsibilities"),
    storage,
    manager,
    authority: {
      workspaces,
      projects,
      principal,
      allowsModel: (provider, model) => provider === "claude" && model === "haiku",
      isRemoteProvider: () => false,
    },
    pages,
    runtime,
    connections: connections ?? {
      validatePrelaunchMonitorSources: noSource,
      assertMonitorCoverage: noSource,
    },
    schedules,
    delivery: delivery.delivery,
  });
  const handlers = new Map<string, PaseoToolDefinition["handler"]>();
  registerBotsResponsibilityToolsInScope(
    { callerAgentId: agent.id },
    host.tools,
    (name, _config, handler) => {
      handlers.set(name, handler);
    },
  );
  const catalog =
    connectedSources && connections
      ? createPaseoToolCatalog({
          agentManager: manager,
          agentStorage: storage,
          providerSnapshotManager: createProviderSnapshotManagerStub().manager,
          logger,
          callerAgentId: agent.id,
          songRuntime: runtime,
          songResponsibilities: host.tools,
          songConnections: {
            service: connections,
            resolveAccess: async (id) => {
              if (id !== agent.id) return null;
              const access = await host!.tools.resolveAccess(id);
              return access
                ? {
                    ownerId: access.ownerId,
                    actor: "agent",
                    callerId: id,
                    agentId: id,
                    authorize: access.authorize,
                  }
                : null;
            },
          },
          assertSongResponsibilityToolDispatch: (id, name, input) =>
            assertBotsResponsibilityToolDispatch(host!, id, name, input),
        })
      : null;
  return {
    home,
    cwd,
    agent,
    manager,
    storage,
    principal,
    timeline,
    host,
    owner,
    schedules,
    starts,
    attention,
    scriptFailures,
    noSource,
    source,
    connections,
    sourceCalls,
    changeSnapshot: () => {
      snapshotText = "reviewed snapshot two";
    },
    handlers,
    catalog,
    mark,
    tick: () => {
      mark("schedule.tick");
      return track(schedules!.tick());
    },
    run: (...args: Parameters<typeof manager.runAgent>) => track(manager.runAgent(...args)),
    beforeCompletion: (callback: () => Promise<void>) => {
      beforeCompletion = callback;
    },
    advance: (value: string) => {
      now = new Date(Date.parse(value) + 1);
    },
    storedResponsibilities: new FileBotsResponsibilityPersistence(join(home, "responsibilities")),
    storedSchedules: new ScheduleStore(join(home, "schedules"), logger),
  };
}

test.each(["quiet", "final"] as const)(
  "real scheduler/manager/host writes one %s update with exact wake identity and scoped attention",
  async (kind) => {
    const f = await integrationFixture();
    const target = {
      serverId: "host",
      workspaceId: "workspace",
      dotId: "dot",
      agentId: f.agent.id,
    };
    const due = new Date(Date.now() + 60000).toISOString();
    const created = await f.host.execute(f.owner, {
      action: "create",
      requestId: "1",
      target,
      expectedProvider: "claude",
      expectedModel: "haiku",
      name: "Offline canonical task",
      objective: "Check this canonical task once",
      updateCriteria: "Report the actual outcome",
      sourceCeiling: [],
      nextWakeAt: due,
      budget: { maxWakes: 1, expiresAt: new Date(Date.now() + 3600000).toISOString() },
    });
    if (created.type !== "responsibility" || !created.record.scheduleId)
      throw new Error("fixture responsibility");
    const record = created.record;
    const scheduleId = created.record.scheduleId;
    expect(
      await new AgentStorage(join(f.home, "agents"), createTestLogger()).get(f.agent.id),
    ).toMatchObject({
      id: target.agentId,
      workspaceId: target.workspaceId,
      owner: { kind: "device", principalId: "original-device" },
      provider: "claude",
      config: { model: "haiku" },
    });
    const responses: PaseoToolResult[] = [];
    f.beforeCompletion(async () => {
      f.mark("wake.observe");
      const observed = f.manager.getCurrentForegroundRun(f.agent.id);
      // An ordinary explicit prompt below must not become a responsibility report.
      if (!observed?.clientMessageId.startsWith("lyre.schedule-run:")) return;
      await f.manager.waitForAgentRunStart(f.agent.id);
      f.mark("wake.schedule.inspect");
      const schedule = await f.schedules.inspect(scheduleId);
      const run = schedule.runs[0];
      if (!run) throw new Error("Missing canonical schedule run");
      expect(observed.clientMessageId).toBe(scheduleRunClientMessageId(scheduleId, run.id));
      f.mark("wake.monitorContext");
      expect(await f.host.monitorContext(f.agent.id)).toMatchObject({ runId: run.id, target });
      const report = {
        id: record.id,
        expectedRevision: record.revision,
        requestId: "2",
        report: {
          kind,
          summary: `${kind} canonical outcome`,
          progress: "Canonical task checked",
          coverage: {
            complete: true,
            checkedAt: new Date().toISOString(),
            cursor: null,
            evidence: ["Scripted canonical turn evidence"],
          },
        },
      };
      f.mark("wake.dispatchGuard");
      await assertBotsResponsibilityToolDispatch(
        f.host,
        f.agent.id,
        "report_bot_responsibility",
        report,
      );
      const handler = f.handlers.get("report_bot_responsibility");
      if (!handler) throw new Error("Missing canonical report tool");
      f.mark("wake.reportTool");
      responses.push(await handler(report, {}));
      f.mark("wake.reportTool.done");
    });
    await f.tick();
    expect(f.starts).not.toHaveBeenCalled();
    f.advance(due);
    await f.tick();
    await f.manager.flush();
    expect(f.scriptFailures).toEqual([]);
    expect(responses).toHaveLength(1);
    expect(responses[0]).toMatchObject({
      structuredContent: { type: "responsibility", record: { lastReport: { kind } } },
    });
    expect(responses[0]?.isError).not.toBe(true);
    expect(f.starts).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      expect.objectContaining({ provider: "claude", model: "haiku", cwd: f.cwd }),
    );
    expect(await f.storedSchedules.get(scheduleId)).toMatchObject({
      status: "completed",
      nextRunAt: null,
      target: { type: "agent", agentId: f.agent.id },
      runs: [{ status: "succeeded", agentId: f.agent.id, workspaceId: target.workspaceId }],
    });
    expect(await f.storedResponsibilities.load("owner")).toMatchObject({
      records: [
        {
          id: record.id,
          wakesUsed: 1,
          status: kind === "final" ? "complete" : "waiting",
          lastReport: { kind },
        },
      ],
      outbox: [{ phase: "delivered", report: { kind } }],
    });
    const notifications = () =>
      f.timeline
        .getCommittedRows(f.agent.id)
        .then((rows) => rows.filter((row) => row.item.type === "notification"));
    const rows = await notifications();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.item).toMatchObject({
      type: "notification",
      message: expect.stringContaining(`${kind} canonical outcome\n\n[Bots update `),
    });
    expect(f.attention).toEqual(kind === "final" ? ["finished"] : []);
    expect(f.manager.getAgent(f.agent.id)?.attention.requiresAttention).toBe(kind === "final");
    await f.manager.clearAgentAttention(f.agent.id);
    await f.host.service.flushOutbox("owner");
    await f.tick();
    expect(await notifications()).toEqual(rows);
    expect(f.starts).toHaveBeenCalledOnce();
    expect(f.manager.getAgent(f.agent.id)?.attention.requiresAttention).toBe(false);
    expect(f.attention).toEqual(kind === "final" ? ["finished"] : []);
    expect(f.noSource).not.toHaveBeenCalled();
    await f.run(f.agent.id, "Ordinary explicit owner message", {
      clientMessageId: "ordinary-owner-message",
    });
    expect(f.attention).toEqual(kind === "final" ? ["finished", "finished"] : ["finished"]);
    expect(f.starts).toHaveBeenCalledTimes(2);
  },
);

test("a real canonical rule wake commits quiet baselines and one changed reaction through the actual gateway and tool catalog", async () => {
  const f = await integrationFixture(false, true);
  if (!f.source || !f.connections || !f.catalog) throw new Error("fixture source gateway");
  const catalog = f.catalog;
  const target = { serverId: "host", workspaceId: "workspace", dotId: "dot", agentId: f.agent.id };
  const created = await f.host.execute(f.owner, {
    action: "create",
    requestId: "1",
    target,
    expectedProvider: "claude",
    expectedModel: "haiku",
    name: "Bounded snapshot rule",
    objective: "Report a changed reviewed snapshot",
    updateCriteria: "One actual changed snapshot",
    sourceCeiling: [f.source],
    nextWakeAt: new Date(Date.now() + 60_000).toISOString(),
    budget: { maxWakes: 4, expiresAt: new Date(Date.now() + 1_800_000).toISOString() },
    sourceRule: {
      mode: "scheduled-source-change",
      comparisonVersion: 1,
      everyMs: 60_000,
      maxUnchangedEveryMs: 240_000,
      maxCheckMs: 120_000,
    },
  });
  if (created.type !== "responsibility") throw new Error("fixture rule");
  let current = created.record;
  const decisions: unknown[] = [];
  f.beforeCompletion(async () => {
    const observed = f.manager.getCurrentForegroundRun(f.agent.id);
    if (!observed?.clientMessageId.startsWith("lyre.schedule-run:")) return;
    await f.manager.waitForAgentRunStart(f.agent.id);
    const schedule = await f.schedules.inspect(current.scheduleId!);
    expect(observed.clientMessageId).toBe(
      scheduleRunClientMessageId(schedule.id, schedule.runs[0]!.id),
    );
    const input = { id: current.id, expectedRevision: current.revision };
    const response = await catalog.executeTool("check_bot_responsibility_sources", input);
    expect(response.isError).not.toBe(true);
    const data = response.structuredContent as { decision: string; triggerId: string | null };
    decisions.push(data.decision);
    expect(
      (await catalog.executeTool("check_bot_responsibility_sources", input)).structuredContent,
    ).toEqual(response.structuredContent);
    if (data.decision === "changed") {
      expect(data.triggerId).toBeTruthy();
      const report = {
        ...input,
        requestId: "2",
        report: {
          kind: "final" as const,
          summary: "The reviewed snapshot changed; the requested reaction completed.",
          progress: "Completed.",
          coverage: {
            complete: true,
            checkedAt: new Date().toISOString(),
            cursor: null,
            evidence: ["Current host-assigned check."],
          },
        },
      };
      const done = await catalog.executeTool("report_bot_responsibility", report);
      expect(done.isError).not.toBe(true);
      expect(
        (await catalog.executeTool("report_bot_responsibility", report)).structuredContent,
      ).toEqual(done.structuredContent);
      await expect(
        catalog.executeTool("report_bot_responsibility", { ...report, requestId: "3" }),
      ).rejects.toThrow("SONG_RESPONSIBILITY_STALE");
    }
  });
  for (let index = 0; index < 3; index++) {
    if (index === 2) f.changeSnapshot();
    f.advance(current.nextWakeAt!);
    await f.tick();
    await f.manager.flush();
    expect(f.scriptFailures).toEqual([]);
    const latest = await f.host.execute(f.owner, {
      action: "snapshot",
      target,
      recordId: current.id,
    });
    if (latest.type !== "snapshot") throw new Error("fixture snapshot");
    current = latest.records[0]!;
  }
  expect(decisions).toEqual(["initial-baseline", "unchanged", "changed"]);
  expect(f.sourceCalls).toHaveBeenCalledTimes(3);
  expect(
    f.sourceCalls.mock.calls.every(
      ([args]) => JSON.stringify(args) === JSON.stringify({ query: "reviewed fixed query" }),
    ),
  ).toBe(true);
  expect(current).toMatchObject({ status: "complete", wakesUsed: 3, nextWakeAt: null });
  expect(f.attention).toEqual(["finished"]);
  expect(
    (await f.timeline.getCommittedRows(f.agent.id)).filter(
      (row) => row.item.type === "notification",
    ),
  ).toHaveLength(3);
  expect(await f.storedResponsibilities.load("owner")).toMatchObject({
    records: [
      {
        sourceRuleState: {
          checkpoint: {
            kind: "changed",
            acknowledged: true,
            completion: { id: expect.any(String) },
          },
        },
      },
    ],
  });
  await f.tick();
  await f.host.service.flushOutbox("owner");
  expect(f.sourceCalls).toHaveBeenCalledTimes(3);
  expect(f.starts).toHaveBeenCalledTimes(3);
}, 120_000); // Three real canonical turns plus gateway/private SQLite/file commits; old case deadlines are unchanged.

test("ambiguous legacy local guards deny durable admission only while their session-scoped turn is active", async () => {
  const f = await integrationFixture();
  // Legacy/ambiguous callbacks omit the new trusted local-owner provenance.
  // They cannot erase an originally session-scoped grant or fabricate recovery.
  let observedActiveDenial = false;
  f.beforeCompletion(async () => {
    await f.manager.waitForAgentRunStart(f.agent.id);
    await f.manager.flush();
    expect(f.manager.hasInFlightRun(f.agent.id)).toBe(true);
    expect(await f.storage.get(f.agent.id)).toMatchObject({
      owner: { kind: "device", principalId: "original-device" },
      restartRecovery: { requiresLiveSession: true },
    });
    await expect(
      f.host.execute(f.owner, {
        action: "create",
        requestId: "1",
        target: { serverId: "host", workspaceId: "workspace", dotId: "dot", agentId: f.agent.id },
        expectedProvider: "claude",
        expectedModel: "haiku",
        name: "During ambiguous local work",
        objective: "Retain the conversation's actual authority",
        updateCriteria: "Report its actual outcome",
        sourceCeiling: [],
        nextWakeAt: new Date(Date.now() + 60000).toISOString(),
        budget: { maxWakes: 1, expiresAt: new Date(Date.now() + 3600000).toISOString() },
      }),
    ).rejects.toThrow("SONG_RESPONSIBILITY_DENIED");
    expect(await f.schedules.list()).toEqual([]);
    observedActiveDenial = true;
  });
  await f.run(f.agent.id, "Ordinary local first message", {
    clientMessageId: "first-local-message",
    assertCanRun: () => {},
    assertAdmissionCurrent: async () => {},
  });
  await f.manager.flush();
  expect(observedActiveDenial).toBe(true);
  expect((await f.storage.get(f.agent.id))?.restartRecovery).toBeUndefined();
  expect(await f.schedules.list()).toEqual([]);
  expect(f.starts).toHaveBeenCalledOnce();
  expect(f.scriptFailures).toEqual([]);
});

test("qualified local owner self-creates once during its guarded active turn and the canonical due wake completes", async () => {
  const f = await integrationFixture(true);
  const due = new Date(Date.now() + 60000).toISOString();
  const permissions = new Set(["daemon.manage", "automation.manage", "workspace.write"]);
  const durableLocalOwner = durableLocalOwnerTurn({
    remote: false,
    developer: false,
    agentMessage: false,
    manager: false,
    remoteInference: f.agent.config.remoteInference === true,
    foreignExecution: f.agent.crossHostLocalWorker === true || f.agent.owner?.kind === "daemon",
    permits: (permission) => f.owner.current() && permissions.has(permission),
  });
  expect(durableLocalOwner).toBe(true);
  expect(f.agent.owner).toBeUndefined();
  let created: SongResponsibility | undefined;
  let reportResult: PaseoToolResult | undefined;
  const createInput = {
    requestId: "1",
    expectedProvider: "claude",
    expectedModel: "haiku",
    name: "Local owner follow-up",
    objective: "Check the owner-authorized task once",
    updateCriteria: "Report its canonical completion",
    sourceCeiling: [],
    nextWakeAt: due,
    budget: { maxWakes: 1, expiresAt: new Date(Date.now() + 3600000).toISOString() },
  };
  const callSelf = async (name: string, input: unknown) => {
    f.mark(`self.guard.${name}`);
    await assertBotsResponsibilityToolDispatch(f.host, f.agent.id, name, input);
    const handler = f.handlers.get(name);
    if (!handler) throw new Error("Missing canonical self tool");
    f.mark(`self.handler.${name}`);
    const result = await handler(input, {});
    f.mark(`self.handler.${name}.done`);
    return result;
  };
  f.beforeCompletion(async () => {
    f.mark("local.observe");
    await f.manager.waitForAgentRunStart(f.agent.id);
    const observed = f.manager.getCurrentForegroundRun(f.agent.id);
    if (observed?.clientMessageId === "qualified-local-owner-message") {
      await f.manager.flush();
      expect(f.manager.hasInFlightRun(f.agent.id)).toBe(true);
      expect(await f.storage.get(f.agent.id)).toMatchObject({
        restartRecovery: { requiresLiveSession: false },
      });
      expect((await f.storage.get(f.agent.id))?.restartRecovery?.principalId).toBeUndefined();
      const first = await callSelf("create_bot_responsibility", createInput);
      expect(first.isError).not.toBe(true);
      const result = SongResponsibilitiesResultSchema.parse(first.structuredContent);
      if (result.type !== "responsibility") throw new Error("Missing self-created responsibility");
      created = result.record;
      expect(await callSelf("create_bot_responsibility", createInput)).toEqual(first);
      const snapshot = await f.host.execute(f.owner, {
        action: "snapshot",
        target: created.target,
      });
      if (snapshot.type !== "snapshot") throw new Error("Missing canonical owner snapshot");
      expect(snapshot.records).toHaveLength(1);
      expect(await f.schedules.list()).toHaveLength(1);
      return;
    }
    if (!created?.scheduleId) throw new Error("Wake started without the original self-create");
    f.mark("local.wake.inspect");
    const schedule = await f.schedules.inspect(created.scheduleId);
    const run = schedule.runs[0];
    if (!run) throw new Error("Missing canonical due run");
    expect(observed?.clientMessageId).toBe(scheduleRunClientMessageId(schedule.id, run.id));
    expect(await f.host.monitorContext(f.agent.id)).toMatchObject({
      responsibilityId: created.id,
      runId: run.id,
      target: created.target,
    });
    reportResult = await callSelf("report_bot_responsibility", {
      id: created.id,
      expectedRevision: created.revision,
      requestId: "2",
      report: {
        kind: "final",
        summary: "Local owner task completed",
        progress: "Checked the canonical task",
        coverage: {
          complete: true,
          checkedAt: new Date().toISOString(),
          cursor: null,
          evidence: ["Scripted exact-wake completion evidence"],
        },
      },
    });
  });
  await f.run(f.agent.id, "Please retain this task and check it later", {
    clientMessageId: "qualified-local-owner-message",
    durableLocalOwner,
    assertCanRun: () => {
      if (!f.owner.current()) throw new Error("Local owner session revoked");
    },
    assertAdmissionCurrent: async () => {
      if (!(await f.owner.authorize())) throw new Error("Local owner admission revoked");
    },
  });
  await f.manager.flush();
  expect(f.scriptFailures).toEqual([]);
  const record = created;
  if (!record?.scheduleId) throw new Error("Missing active-turn self-create");
  expect(
    await f.host.execute(f.owner, { action: "snapshot", target: record.target }),
  ).toMatchObject({
    type: "snapshot",
    records: [{ id: record.id, wakesUsed: 0 }],
  });
  expect(await f.schedules.list()).toHaveLength(1);
  expect(f.starts).toHaveBeenCalledOnce();
  expect(f.attention).toEqual(["finished"]);
  await f.manager.clearAgentAttention(f.agent.id);
  await f.tick();
  expect(f.starts).toHaveBeenCalledOnce();
  f.advance(due);
  await f.tick();
  await f.manager.flush();
  expect(f.scriptFailures).toEqual([]);
  expect(reportResult?.isError).not.toBe(true);
  expect(reportResult).toMatchObject({
    structuredContent: { type: "responsibility", record: { id: record.id, status: "complete" } },
  });
  expect(await f.storedSchedules.get(record.scheduleId)).toMatchObject({
    status: "completed",
    runs: [{ status: "succeeded", agentId: f.agent.id }],
  });
  expect(await f.storedResponsibilities.load("owner")).toMatchObject({
    records: [{ id: record.id, wakesUsed: 1, desiredState: "complete", status: "complete" }],
    outbox: [{ phase: "delivered", report: { summary: "Local owner task completed" } }],
  });
  expect(
    (await f.timeline.getCommittedRows(f.agent.id)).filter(
      (row) => row.item.type === "notification",
    ),
  ).toHaveLength(1);
  expect(f.attention).toEqual(["finished", "finished"]);
  await f.tick();
  await f.host.service.flushOutbox("owner");
  expect(f.starts).toHaveBeenCalledTimes(2);
  expect(f.attention).toEqual(["finished", "finished"]);
  expect(f.principal).not.toHaveBeenCalled();
  expect(f.noSource).not.toHaveBeenCalled();
});
