// Stopping a collaborator's turn through the real agent manager: a revoke that lands while the
// turn is still starting, and a turn something else steered into, must both be stopped.
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { AgentManager } from "../../../server/agent/agent-manager.js";
import { AgentStorage } from "../../../server/agent/agent-storage.js";
import type {
  AgentClient,
  AgentSession,
  AgentStreamEvent,
} from "../../../server/agent/agent-sdk-types.js";
import { createWorkspaceShareHost } from "./host-adapter.js";

function gate() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

async function until(check: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 200 && !check(); attempt += 1)
    await new Promise((resolve) => setTimeout(resolve, 5));
  expect(check()).toBe(true);
}

async function fixture() {
  const directory = await mkdtemp(join(tmpdir(), "amble-share-cancel-"));
  const logger = createTestLogger();
  const storage = new AgentStorage(join(directory, "agents"), logger);
  const listeners = new Set<(event: AgentStreamEvent) => void>();
  const entered = gate();
  const release = gate();
  let turnId = "";
  const emit = (event: AgentStreamEvent) => {
    for (const listener of listeners) listener(event);
  };
  const capabilities = {
    supportsStreaming: true,
    supportsSessionPersistence: true,
    supportsDynamicModes: false,
    supportsMcpServers: false,
    supportsReasoningStream: false,
    supportsToolInvocations: true,
  };
  const interrupt = vi.fn(async () => {
    emit({ type: "turn_canceled", provider: "codex", turnId, reason: "interrupted" });
  });
  const session: AgentSession = {
    id: "share-cancel-session",
    provider: "codex",
    capabilities,
    run: async () => {
      throw new Error("Unexpected provider run");
    },
    // A slow start: the agent program is still taking the prompt.
    startTurn: async () => {
      entered.resolve();
      await release.promise;
      return { turnId: (turnId = randomUUID()) };
    },
    subscribe: (callback) => {
      listeners.add(callback);
      return () => {
        listeners.delete(callback);
      };
    },
    async *streamHistory() {},
    getRuntimeInfo: async () => ({ provider: "codex", sessionId: "share-cancel-session" }),
    getAvailableModes: async () => [],
    getCurrentMode: async () => null,
    setMode: async () => {},
    getPendingPermissions: () => [],
    respondToPermission: async () => {},
    describePersistence: () => ({ provider: "codex", sessionId: "share-cancel-session" }),
    interrupt,
    close: async () => {},
    steerActiveTurn: async () => ({ status: "accepted" }),
  };
  const client: AgentClient = {
    provider: "codex",
    capabilities,
    isAvailable: async () => true,
    fetchCatalog: async () => ({ models: [], modes: [] }),
    createSession: async () => session,
    resumeSession: async () => session,
  };
  const manager = new AgentManager({ clients: { codex: client }, registry: storage, logger });
  const agent = await manager.createAgent({ provider: "codex", cwd: directory }, undefined, {
    workspaceId: "shared-workspace",
  });
  const host = createWorkspaceShareHost({
    paid: () => true,
    agentManager: manager,
    agentStorage: storage,
    workspaces: { get: async () => null },
    routes: () => ({}),
    botChat: async () => false,
    isOwnerPrincipal: () => true,
    logger,
  });
  onTestFinished(async () => {
    release.resolve();
    manager.prepareForShutdown();
    emit({ type: "turn_completed", provider: "codex", turnId });
    if (manager.getAgent(agent.id)) await manager.closeAgent(agent.id);
    await manager.flushForShutdown();
    await storage.flush();
    await rm(directory, { recursive: true, force: true });
  });
  const started = () => Boolean(manager.getAgent(agent.id)?.activeForegroundTurnId);
  return { manager, host, agent, entered, release, interrupt, started, emit };
}

test("a revoke that lands while the turn is starting stops it once it has started", async () => {
  const f = await fixture();
  const turn = await f.host.send(f.agent.id, "Collaborator message", "guest-1", async () => {});
  await f.entered.promise;
  const cancel = f.host.stop(f.agent.id, "guest-1", false);
  f.release.resolve();
  await cancel;
  await until(() => f.interrupt.mock.calls.length > 0);
  await turn.done;
});

test("a cancel asked for before the turn was even requested still stops it", async () => {
  const f = await fixture();
  const cancel = f.host.stop(f.agent.id, "guest-1", false);
  const turn = await f.host.send(f.agent.id, "Collaborator message", "guest-1", async () => {});
  f.release.resolve();
  await cancel;
  await until(() => f.interrupt.mock.calls.length > 0);
  await turn.done;
});

test("a guest's turn that something else steered into is still stopped", async () => {
  const f = await fixture();
  const turn = await f.host.send(f.agent.id, "Collaborator message", "guest-1", async () => {});
  f.release.resolve();
  await until(f.started);
  await f.manager.steerAgentRun(f.agent.id, "The Owner adds this", { clientMessageId: "owner-1" });
  await f.host.stop(f.agent.id, "guest-1", false);
  await until(() => f.interrupt.mock.calls.length > 0);
  await turn.done;
});

test("a message sent while the Owner's turn runs joins it, and stopping it stops the turn", async () => {
  const f = await fixture();
  const owner = f.manager.streamAgent(f.agent.id, "The Owner's work", {
    clientMessageId: "owner-1",
  });
  const drained = (async () => {
    for await (const _event of owner) {
      // Keeps the Owner's turn moving.
    }
  })();
  f.release.resolve();
  await until(f.started);
  const joined = await f.host.send(f.agent.id, "Guest message", "guest-1", async () => {});
  expect(joined.steered).toBe(true);
  expect(f.interrupt).not.toHaveBeenCalled();
  let over = false;
  void joined.done.then(() => (over = true));
  await new Promise((resolve) => setTimeout(resolve, 600));
  // The message is still being worked on while the turn it joined runs.
  expect(over).toBe(false);
  await f.host.stop(f.agent.id, "guest-1", true);
  await until(() => f.interrupt.mock.calls.length > 0);
  await drained;
  await joined.done;
});

test("stopping a turn that has already finished does nothing", async () => {
  const f = await fixture();
  await expect(f.host.stop(f.agent.id, "never-sent", false)).resolves.toBeUndefined();
  expect(f.interrupt).not.toHaveBeenCalled();
});

test("a request already waiting is marked once the chat is shared", async () => {
  const f = await fixture();
  const turn = await f.host.send(f.agent.id, "Collaborator message", "guest-1", async () => {});
  f.release.resolve();
  await until(f.started);
  f.emit({
    type: "permission_requested",
    provider: "codex",
    request: { id: "waiting", provider: "codex", name: "Bash", kind: "tool" },
  });
  const pending = () => f.manager.getAgent(f.agent.id)?.pendingPermissions.get("waiting");
  await until(() => Boolean(pending()));
  expect(pending()?.metadata?.workspaceShare).toBeUndefined();
  f.manager.setWorkspaceShareAuthority({ isShared: () => true });
  f.host.markPendingPermissions(f.agent.id);
  expect(pending()?.metadata?.workspaceShare).toBe(true);
  // A guest's message would dismiss the waiting request, so it is refused.
  await expect(f.host.send(f.agent.id, "Guest again", "guest-2", async () => {})).rejects.toThrow(
    "WORKSPACE_SHARE_AGENT_BUSY",
  );
  expect(pending()).toBeDefined();
  await f.host.stop(f.agent.id, "guest-1", false);
  await turn.done;
});
