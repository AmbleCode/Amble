import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { setImmediate as nextTurn } from "node:timers/promises";
import type { AgentClient, AgentSession, AgentStreamEvent } from "../agent-sdk-types.js";

const mode = process.argv[2];
assert(
  mode === "close" ||
    mode === "archive" ||
    mode === "resume" ||
    mode === "idle-durable" ||
    mode === "close-durable" ||
    mode === "calibration",
);
assert(global.gc, "Run the isolated fixture with --expose-gc");
const collect = global.gc;
const cycleCount = 8;
const agentsPerCycle = 2;
const rowsPerAgent = 64;
const bytesPerRow = 32 * 1024;
const payloadBytesPerCycle = agentsPerCycle * rowsPerAgent * bytesPerRow;

async function sample() {
  // WeakRef targets survive the current job. Cross job boundaries before GC
  // and let asynchronous closure/persistence continuations settle.
  for (let index = 0; index < 3; index++) {
    await nextTurn();
    collect();
  }
  const { heapUsed, heapTotal, rss, external, arrayBuffers } = process.memoryUsage();
  return { heapUsed, heapTotal, rss, external, arrayBuffers };
}

function payload() {
  // Unique flat strings avoid deduplication and rope artifacts in known payload.
  return randomBytes(bytesPerRow / 2).toString("hex");
}

if (mode === "calibration") {
  const before = await sample();
  let held: string[] | null = Array.from({ length: 1024 }, payload);
  const loaded = await sample();
  assert.equal(
    held.reduce((bytes, text) => bytes + text.length, 0),
    32 * 1024 * 1024,
  );
  held = null;
  const released = await sample();
  process.stdout.write(JSON.stringify({ mode, before, loaded, released }));
} else {
  const root = await mkdtemp(join(tmpdir(), "amble-host-memory-probe-"));
  process.env.AMBLE_HOME = root;
  process.env.AMBLE_SUPERVISED = "0";
  const [
    { AgentManager },
    { AgentStorage },
    { ensureAgentLoaded },
    { createTestLogger },
    timelineModule,
    databaseModule,
  ] = await Promise.all([
    import("../agent-manager.js"),
    import("../agent-storage.js"),
    import("../agent-loading.js"),
    import("../../../test-utils/test-logger.js"),
    import("../timeline/index.js"),
    import("../../database/index.js"),
  ]);
  const { AgentTimeline, timelineSchema } = timelineModule;
  const { SqliteTimelineBackend } = await import("../timeline/internal/sqlite-backend.js");
  const logger = createTestLogger();
  const storage = new AgentStorage(join(root, "agents"), logger);
  const durable = mode === "idle-durable" || mode === "close-durable";
  const database = durable
    ? databaseModule.openDaemonDatabase({
        path: join(root, "timeline.sqlite"),
        modules: [timelineSchema],
        logger,
      })
    : undefined;
  const timeline = database
    ? new AgentTimeline(new SqliteTimelineBackend(database))
    : new AgentTimeline();
  let clock = 0;
  const sessionRefs: WeakRef<AgentSession>[] = [];
  const itemRefs: WeakRef<object>[] = [];
  let subscriptions = 0;
  let closedSessions = 0;
  const capabilities = {
    supportsStreaming: true,
    supportsSessionPersistence: true,
    supportsDynamicModes: false,
    supportsMcpServers: false,
    supportsReasoningStream: false,
    supportsToolInvocations: true,
  };

  function makeSession(id = randomUUID()): AgentSession {
    const subscribers = new Set<(event: AgentStreamEvent) => void>();
    const session: AgentSession = {
      provider: "codex",
      id,
      capabilities,
      run: async () => ({ sessionId: id, finalText: "", timeline: [] }),
      startTurn: async () => ({ turnId: randomUUID() }),
      subscribe(callback) {
        subscribers.add(callback);
        subscriptions++;
        return () => {
          if (subscribers.delete(callback)) subscriptions--;
        };
      },
      async *streamHistory() {},
      getRuntimeInfo: async () => ({ provider: "codex", sessionId: id }),
      getAvailableModes: async () => [],
      getCurrentMode: async () => null,
      setMode: async () => {},
      getPendingPermissions: () => [],
      respondToPermission: async () => {},
      describePersistence: () => ({ provider: "codex", sessionId: id }),
      interrupt: async () => {},
      close: async () => {
        closedSessions++;
      },
      getIdleRuntimeReleaseSafety: async () => "safe",
    };
    sessionRefs.push(new WeakRef(session));
    return session;
  }

  const client: AgentClient = {
    provider: "codex",
    capabilities,
    isAvailable: async () => true,
    createSession: async () => makeSession(),
    resumeSession: async (handle) => makeSession(handle.sessionId),
  };
  const manager = new AgentManager({
    clients: { codex: client },
    registry: storage,
    logger,
    timeline,
    idleRuntimeClock: () => clock,
    // This synthetic fixture has no task queue or schedule; absence is positively known.
    idleRuntimeHasExternalWork: () => false,
    idleRuntimeScheduleGuard: async () => () => true,
    idleRuntimeMemory: () => ({ availableBytes: 50, totalBytes: 100 }),
  });
  const ids: string[] = [];

  async function createHistory() {
    const agent = await manager.createAgent({ provider: "codex", cwd: root }, undefined, {
      workspaceId: "memory-probe",
      initialTitle: "Synthetic memory probe",
      labels: { "amble.chat.visibility": '{"visible":false,"changeId":"memory-fixture"}' },
    });
    ids.push(agent.id);
    for (let row = 0; row < rowsPerAgent; row++) {
      const item = {
        type: row % 2 ? ("assistant_message" as const) : ("user_message" as const),
        text: payload(),
      };
      if (row === 0) itemRefs.push(new WeakRef(item));
      await manager.appendTimelineItem(agent.id, item);
    }
    if (mode === "archive") await manager.archiveAgent(agent.id);
    else if (mode === "idle-durable") {
      clock += 60 * 60 * 1000;
      assert.equal(await manager.releaseIdleAgentRuntimes(), 1);
    } else await manager.closeAgent(agent.id);
  }

  // Rows the daemon still holds in process memory after the agent closed. With a durable
  // timeline the rows live in SQLite and nothing per agent is resident, so only a memory-backed
  // timeline can report any.
  async function retainedHistory() {
    if (durable) return { rows: 0, textBytes: 0 };
    let rows = 0;
    let textBytes = 0;
    for (const id of ids) {
      if (!(await timeline.describe({ agentId: id }))) continue;
      for (const row of await timeline.readRows({ agentId: id })) {
        rows++;
        if (row.item.type === "user_message" || row.item.type === "assistant_message")
          textBytes += row.item.text.length;
      }
    }
    return { rows, textBytes };
  }

  async function snapshot() {
    await manager.flush();
    const memory = await sample();
    return {
      ...memory,
      liveAgents: manager.listAgents().length,
      subscriptions,
      reachableSessions: sessionRefs.filter((ref) => ref.deref()).length,
      reachableHistorySamples: itemRefs.filter((ref) => ref.deref()).length,
      reportedTimelineItems: manager.getMetricsSnapshot().timelineStats.totalItems,
      ...(await retainedHistory()),
    };
  }

  async function runCycle(cycle: number) {
    if (mode !== "resume" || cycle === 0) {
      for (let index = 0; index < agentsPerCycle; index++) await createHistory();
      return;
    }
    for (const id of ids) {
      await ensureAgentLoaded(id, { agentManager: manager, agentStorage: storage, logger });
      await manager.closeAgent(id);
    }
  }

  try {
    // Warm registration, persistence and archive before measuring churn.
    async function warmup() {
      const warm = await manager.createAgent({ provider: "codex", cwd: root }, undefined, {});
      await manager.archiveAgent(warm.id);
    }
    await warmup();
    const before = await snapshot();
    const rounds = [];
    for (let cycle = 0; cycle < cycleCount; cycle++) {
      await runCycle(cycle);
      rounds.push({ cycle: cycle + 1, ...(await snapshot()) });
    }
    for (const id of ids) {
      if (mode === "archive") continue;
      await ensureAgentLoaded(id, { agentManager: manager, agentStorage: storage, logger });
      await manager.archiveAgent(id);
    }
    const records = await storage.listAll();
    assert.equal(records.filter((record) => record.archivedAt).length, ids.length + 1);
    let savedTimelineRows = 0;
    if (durable) {
      for (const id of ids) savedTimelineRows += (await timeline.readRows({ agentId: id })).length;
      assert.equal(savedTimelineRows, ids.length * rowsPerAgent);
    }
    // An archived chat keeps its history for reading without its provider; deleting it releases.
    const archived = await snapshot();
    for (const id of ids) await manager.deleteAgentState(id);
    // Let deletion continuations settle before the collected sample that must show release.
    await snapshot();
    const afterArchive = await snapshot();
    process.stdout.write(
      JSON.stringify({
        mode,
        cycleCount,
        agentsPerCycle,
        rowsPerAgent,
        bytesPerRow,
        payloadBytesPerCycle,
        before,
        rounds,
        archived,
        afterArchive,
        closedSessions,
        savedArchivedRecords: records.length,
        savedTimelineRows,
      }),
    );
  } finally {
    manager.prepareForShutdown();
    for (const agent of manager.listAgents()) await manager.closeAgent(agent.id);
    await manager.flushForShutdown();
    await timeline.close();
    database?.close();
    assert.equal(dirname(root), resolve(tmpdir()));
    assert(basename(root).startsWith("amble-host-memory-probe-"));
    await rm(root, { recursive: true, force: true });
  }
}
