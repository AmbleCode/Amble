// A chat that runs only pre-approved actions (ADR-0452) at the manager's permission seam. Amble-written.
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import { createTempDir, removeTempDir } from "../../test-utils/temp-dir.js";
import { createTestLogger } from "../../test-utils/test-logger.js";
import { AgentManager } from "./agent-manager.js";
import { AgentStorage } from "./agent-storage.js";
import { INTERNAL_ACTOR } from "../../features/agent-session/agent-mode-guard/index.js";
import type { AgentClient, AgentSession, AgentStreamEvent } from "./agent-sdk-types.js";

async function harness(initialMode: string) {
  const root = await createTempDir("amble-preapproved-", { cleanup: "manual" });
  const previousHome = process.env.AMBLE_HOME;
  process.env.AMBLE_HOME = join(root, "home");
  await mkdir(process.env.AMBLE_HOME, { recursive: true });
  const logger = createTestLogger();
  const storage = new AgentStorage(join(root, "agents"), logger);
  const subscribers = new Set<(event: AgentStreamEvent) => void>();
  const respond = vi.fn(async () => {});
  let mode = initialMode;
  const id = randomUUID();
  const session = {
    provider: "codex",
    id,
    capabilities: {
      supportsStreaming: true,
      supportsSessionPersistence: true,
      supportsDynamicModes: true,
      supportsMcpServers: false,
      supportsReasoningStream: false,
      supportsToolInvocations: true,
    },
    run: async () => ({ sessionId: id, finalText: "", timeline: [] }),
    startTurn: vi.fn(async () => ({ turnId: randomUUID() })),
    subscribe: (callback: (event: AgentStreamEvent) => void) => {
      subscribers.add(callback);
      return () => subscribers.delete(callback);
    },
    async *streamHistory() {},
    getRuntimeInfo: async () => ({ provider: "codex", sessionId: id }),
    getAvailableModes: async () => [
      { id: "default", label: "Default" },
      { id: "bypassPermissions", label: "Bypass" },
    ],
    getCurrentMode: async () => mode,
    setMode: vi.fn(async (next: string) => {
      mode = next;
    }),
    getPendingPermissions: () => [],
    respondToPermission: respond,
    describePersistence: () => ({ provider: "codex", sessionId: id }),
    interrupt: async () => {},
    close: vi.fn(async () => {}),
  } satisfies AgentSession;
  const client: AgentClient = {
    provider: "codex",
    capabilities: session.capabilities,
    isAvailable: async () => true,
    createSession: async () => session,
    resumeSession: async () => session,
  };
  const manager = new AgentManager({ clients: { codex: client }, registry: storage, logger });
  const agent = await manager.createAgent(
    { provider: "codex", cwd: root, modeId: initialMode },
    undefined,
    { workspaceId: "workspace-1" },
  );
  onTestFinished(async () => {
    manager.prepareForShutdown();
    for (const current of manager.listAgents()) await manager.closeAgent(current.id);
    await manager.flushForShutdown();
    if (previousHome === undefined) delete process.env.AMBLE_HOME;
    else process.env.AMBLE_HOME = previousHome;
    await removeTempDir(root);
  });
  const emit = (request: Record<string, unknown>) => {
    for (const callback of subscribers) {
      callback({
        type: "permission_requested",
        provider: "codex",
        request: { provider: "codex", kind: "tool", ...request } as never,
      });
    }
  };
  return { manager, agent, respond, emit, session };
}

test("an ask-first chat can turn pre-approved-only on, and a request is refused, listed and reported", async () => {
  const h = await harness("default");
  expect((await h.manager.setPreapprovedOnly(h.agent.id, true)).refused).toBeUndefined();
  h.emit({ id: "p1", name: "Bash", input: { command: "rm -rf build" } });
  await vi.waitFor(() =>
    expect(h.respond).toHaveBeenCalledWith("p1", expect.objectContaining({ behavior: "deny" })),
  );
  expect(h.manager.getAgent(h.agent.id)?.pendingPermissions.size).toBe(0);
  expect(h.manager.preapprovedReport(h.agent.id)).toMatchObject({
    enabled: true,
    total: 1,
    items: [{ kind: "command", target: "rm -rf build" }],
  });
  await vi.waitFor(async () =>
    expect(await h.manager.getTimeline(h.agent.id)).toContainEqual(
      expect.objectContaining({
        type: "notification",
        message: expect.stringContaining("command: rm -rf build"),
      }),
    ),
  );
});

test("a questions-style prompt is still shown in a pre-approved-only chat", async () => {
  const h = await harness("default");
  await h.manager.setPreapprovedOnly(h.agent.id, true);
  h.emit({ id: "q1", name: "AskUserQuestion", kind: "question" });
  await vi.waitFor(() => expect(h.manager.getAgent(h.agent.id)?.pendingPermissions.size).toBe(1));
  expect(h.respond).not.toHaveBeenCalled();
});

test("a mode that never asks cannot turn it on, and cannot be switched back on while it is on", async () => {
  const open = await harness("bypassPermissions");
  expect(await open.manager.setPreapprovedOnly(open.agent.id, true)).toMatchObject({
    refused: "mode_too_open",
    report: { enabled: false },
  });
  const h = await harness("default");
  await h.manager.setPreapprovedOnly(h.agent.id, true);
  await expect(
    h.manager.setAgentMode(h.agent.id, "bypassPermissions", INTERNAL_ACTOR),
  ).rejects.toThrow(/PREAPPROVED_ONLY/);
  expect(h.session.setMode).not.toHaveBeenCalled();
  await expect(
    h.manager.setAgentOptions(h.agent.id, { auto_accept: true }, INTERNAL_ACTOR),
  ).rejects.toThrow(/PREAPPROVED_ONLY/);
});

test("turning it off lists nothing more and brings prompts back", async () => {
  const h = await harness("default");
  await h.manager.setPreapprovedOnly(h.agent.id, true);
  h.emit({ id: "p2", name: "Bash", input: { command: "ls" } });
  await vi.waitFor(() => expect(h.respond).toHaveBeenCalled());
  const off = await h.manager.setPreapprovedOnly(h.agent.id, false);
  expect(off.report).toMatchObject({ enabled: false, total: 1 });
  h.emit({ id: "p3", name: "Bash", input: { command: "ls" } });
  await vi.waitFor(() => expect(h.manager.getAgent(h.agent.id)?.pendingPermissions.size).toBe(1));
});

test("an unknown chat is reported as unknown", async () => {
  const h = await harness("default");
  expect(await h.manager.setPreapprovedOnly("nope", true)).toMatchObject({
    refused: "unknown_chat",
  });
  expect(h.manager.preapprovedReport("nope")).toBeNull();
});
