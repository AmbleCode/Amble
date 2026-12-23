// The manager's permission seam applies the owner's per-tool rules (ADR-0452). Amble-written.
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import { createTestLogger } from "../../test-utils/test-logger.js";
import {
  listExpiredPrompts,
  resetExpiredPromptsForTest,
} from "../../features/safety/tool-approval-rules/index.js";
import { AgentManager } from "./agent-manager.js";
import { AgentStorage } from "./agent-storage.js";
import type { AgentClient, AgentSession, AgentStreamEvent } from "./agent-sdk-types.js";

async function harness(tools: Record<string, string> | null) {
  const root = await mkdtemp(join(tmpdir(), "amble-tool-rules-"));
  const previousHome = process.env.AMBLE_HOME;
  process.env.AMBLE_HOME = join(root, "home");
  await mkdir(process.env.AMBLE_HOME, { recursive: true });
  if (tools) {
    await writeFile(
      join(process.env.AMBLE_HOME, "tool-approval-rules.json"),
      JSON.stringify({ version: 1, tools }),
    );
  }
  resetExpiredPromptsForTest();
  const logger = createTestLogger();
  const storage = new AgentStorage(join(root, "agents"), logger);
  const subscribers = new Set<(event: AgentStreamEvent) => void>();
  const respond = vi.fn(async () => {});
  const id = randomUUID();
  const session = {
    provider: "codex",
    id,
    capabilities: {
      supportsStreaming: true,
      supportsSessionPersistence: true,
      supportsDynamicModes: false,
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
    getAvailableModes: async () => [],
    getCurrentMode: async () => null,
    setMode: vi.fn(async () => {}),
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
  const agent = await manager.createAgent({ provider: "codex", cwd: root }, undefined, {
    workspaceId: "workspace-1",
  });
  onTestFinished(async () => {
    manager.prepareForShutdown();
    for (const current of manager.listAgents()) await manager.closeAgent(current.id);
    await manager.flushForShutdown();
    if (previousHome === undefined) delete process.env.AMBLE_HOME;
    else process.env.AMBLE_HOME = previousHome;
    await rm(root, { recursive: true, force: true });
  });
  const emit = (request: Record<string, unknown>) => {
    for (const callback of subscribers) {
      callback({
        type: "permission_requested",
        provider: "codex",
        request: {
          provider: "codex",
          kind: "tool",
          suggestions: [{ type: "addRules" }],
          actions: [
            { id: "reject", label: "Deny", behavior: "deny" },
            { id: "accept", label: "Allow", behavior: "allow" },
            { id: "always", label: "Always", behavior: "allow" },
          ],
          ...request,
        } as never,
      });
    }
  };
  const emitEvent = (event: AgentStreamEvent) => {
    for (const callback of subscribers) callback(event);
  };
  return { manager, agent, respond, emit, emitEvent };
}

test("a deny rule answers the request without showing it", async () => {
  const h = await harness({ "mcp__mail__send(to=*@blocked.example)": "deny" });
  h.emit({ id: "p1", name: "mcp__mail__send", input: { to: "x@blocked.example" } });
  await vi.waitFor(() =>
    expect(h.respond).toHaveBeenCalledWith("p1", expect.objectContaining({ behavior: "deny" })),
  );
  expect(h.manager.getAgent(h.agent.id)?.pendingPermissions.size).toBe(0);
});

test("an allow rule answers allow with the one-time action", async () => {
  const h = await harness({ "mcp__notes__*": "allow" });
  h.emit({ id: "p2", name: "mcp__notes__append", input: { text: "hi" } });
  await vi.waitFor(() =>
    expect(h.respond).toHaveBeenCalledWith("p2", { behavior: "allow", selectedActionId: "accept" }),
  );
});

test("an ask rule shows the request once-only and an Always answer is narrowed", async () => {
  const h = await harness({ "mcp__mail__*": "ask" });
  h.emit({ id: "p3", name: "mcp__mail__send", input: { to: "a@ok.example" } });
  await vi.waitFor(() => expect(h.manager.getAgent(h.agent.id)?.pendingPermissions.size).toBe(1));
  const shown = h.manager.getPendingPermissions(h.agent.id)[0]!;
  expect(shown.actions?.map((a) => a.id)).toEqual(["reject", "accept"]);
  expect(shown.suggestions).toBeUndefined();
  expect(h.respond).not.toHaveBeenCalled();
  await h.manager.respondToPermission(h.agent.id, "p3", {
    behavior: "allow",
    selectedActionId: "always",
    updatedPermissions: [{ type: "addRules" }],
  });
  expect(h.respond).toHaveBeenCalledWith("p3", { behavior: "allow", selectedActionId: "accept" });
});

test("an unreadable rules file denies instead of running the call", async () => {
  const h = await harness({});
  await writeFile(join(process.env.AMBLE_HOME!, "tool-approval-rules.json"), "{");
  h.emit({ id: "p4", name: "mcp__notes__append", input: {} });
  await vi.waitFor(() =>
    expect(h.respond).toHaveBeenCalledWith("p4", expect.objectContaining({ behavior: "deny" })),
  );
});

test("without rules the request is shown as before", async () => {
  const h = await harness(null);
  h.emit({ id: "p5", name: "mcp__notes__append", input: {} });
  await vi.waitFor(() => expect(h.manager.getAgent(h.agent.id)?.pendingPermissions.size).toBe(1));
  expect(h.respond).not.toHaveBeenCalled();
});

test("a prompt whose turn ended is kept so its rule can be saved for next time", async () => {
  const h = await harness(null);
  h.emit({ id: "p6", name: "mcp__notes__append", input: { text: "x" } });
  await vi.waitFor(() => expect(h.manager.getAgent(h.agent.id)?.pendingPermissions.size).toBe(1));
  h.emitEvent({ type: "turn_failed", provider: "codex", error: "stopped" } as AgentStreamEvent);
  await vi.waitFor(() => expect(listExpiredPrompts().map((e) => e.requestId)).toContain("p6"));
});
