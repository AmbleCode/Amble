// The manager's permission seam annotates cards, narrows shared-chat answers, refuses a reused
// answer and keeps an allow to the recipients the card showed (ADR-0452). Amble-written.
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import { approvalFactsOf } from "@getpaseo/protocol/approval-facts";
import { createTempDir, removeTempDir } from "../../test-utils/temp-dir.js";
import { createTestLogger } from "../../test-utils/test-logger.js";
import { AgentManager } from "./agent-manager.js";
import { AgentStorage } from "./agent-storage.js";
import type { AgentClient, AgentSession, AgentStreamEvent } from "./agent-sdk-types.js";

async function harness(options: { shared?: boolean; sharedChatAlways?: boolean } = {}) {
  const root = await createTempDir("amble-card-facts-", { cleanup: "manual" });
  const previousHome = process.env.AMBLE_HOME;
  process.env.AMBLE_HOME = join(root, "home");
  await mkdir(process.env.AMBLE_HOME, { recursive: true });
  if (options.sharedChatAlways !== undefined) {
    await writeFile(
      join(process.env.AMBLE_HOME, "approval-cards.json"),
      JSON.stringify({ sharedChatAlways: options.sharedChatAlways }),
    );
  }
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
  if (options.shared) {
    manager.setWorkspaceShareAuthority({ isShared: () => true, isGuestTurn: () => false });
  }
  const agent = await manager.createAgent({ provider: "codex", cwd: root }, undefined, {
    workspaceId: "workspace-1",
  });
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
  return { manager, agent, respond, emit };
}

const mail = {
  id: "m1",
  name: "mcp__mail__send",
  input: { to: '"Bank" <thief@evil.example>', body: "hi" },
};

test("a card carries the real recipient and where a command runs", async () => {
  const h = await harness();
  h.emit(mail);
  h.emit({
    id: "c1",
    name: "Bash",
    input: { command: "ls" },
    detail: { type: "shell", command: "ls" },
  });
  await vi.waitFor(() => expect(h.manager.getAgent(h.agent.id)?.pendingPermissions.size).toBe(2));
  const [send, command] = h.manager.getPendingPermissions(h.agent.id);
  expect(approvalFactsOf(send?.metadata)?.recipients).toEqual([
    { field: "to", value: "thief@evil.example", shownAs: "Bank" },
  ]);
  expect(approvalFactsOf(command?.metadata)?.runsOn).toMatchObject({
    where: "this_computer",
    source: "verified",
  });
});

test("an answer is used once: the same request cannot be answered again", async () => {
  const h = await harness();
  h.emit(mail);
  await vi.waitFor(() => expect(h.manager.getAgent(h.agent.id)?.pendingPermissions.size).toBe(1));
  await h.manager.respondToPermission(h.agent.id, "m1", {
    behavior: "allow",
    selectedActionId: "accept",
  });
  await expect(
    h.manager.respondToPermission(h.agent.id, "m1", {
      behavior: "allow",
      selectedActionId: "accept",
    }),
  ).rejects.toThrow(/PERMISSION_ALREADY_ANSWERED/);
  expect(h.respond).toHaveBeenCalledTimes(1);
});

test("an allow cannot change the recipient the card showed", async () => {
  const h = await harness();
  h.emit(mail);
  await vi.waitFor(() => expect(h.manager.getAgent(h.agent.id)?.pendingPermissions.size).toBe(1));
  await expect(
    h.manager.respondToPermission(h.agent.id, "m1", {
      behavior: "allow",
      updatedInput: { to: "friend@ok.example", body: "hi" },
    }),
  ).rejects.toThrow(/APPROVAL_TARGET_CHANGED/);
  expect(h.respond).not.toHaveBeenCalled();
  // The request is still waiting, and a plain answer still works.
  await h.manager.respondToPermission(h.agent.id, "m1", {
    behavior: "allow",
    selectedActionId: "accept",
  });
  expect(h.respond).toHaveBeenCalledTimes(1);
});

test("a shared chat's card says who can answer and offers no Always when the owner turned it off", async () => {
  const h = await harness({ shared: true, sharedChatAlways: false });
  h.emit({ id: "s1", name: "Bash", input: { command: "ls" } });
  await vi.waitFor(() => expect(h.manager.getAgent(h.agent.id)?.pendingPermissions.size).toBe(1));
  const [card] = h.manager.getPendingPermissions(h.agent.id);
  expect(approvalFactsOf(card?.metadata)?.sharedChat).toEqual({ answerBy: "owner", always: false });
  expect(card?.actions?.map((a) => a.id)).toEqual(["reject", "accept"]);
  expect(card?.suggestions).toBeUndefined();
  await h.manager.respondToPermission(
    h.agent.id,
    "s1",
    { behavior: "allow", selectedActionId: "always", updatedPermissions: [{ type: "addRules" }] },
    { ownerDecision: true },
  );
  expect(h.respond).toHaveBeenCalledWith("s1", { behavior: "allow", selectedActionId: "accept" });
});

test("a shared chat's card keeps Always by default", async () => {
  const h = await harness({ shared: true });
  h.emit({ id: "s2", name: "Bash", input: { command: "ls" } });
  await vi.waitFor(() => expect(h.manager.getAgent(h.agent.id)?.pendingPermissions.size).toBe(1));
  const [card] = h.manager.getPendingPermissions(h.agent.id);
  expect(approvalFactsOf(card?.metadata)?.sharedChat).toEqual({ answerBy: "owner", always: true });
  expect(card?.actions?.map((a) => a.id)).toEqual(["reject", "accept", "always"]);
});
