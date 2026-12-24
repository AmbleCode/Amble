import { existsSync, mkdirSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AgentTimelineItem } from "../../../server/agent/agent-sdk-types.js";
import {
  createStoredAgentTimeline,
  timelineSchema,
  type AgentTimeline,
} from "../../../server/agent/timeline/index.js";
import { openDaemonDatabase, type DaemonDatabase } from "../../../server/database/index.js";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { createHostChatArtifacts } from "./composition.js";
import { ChatArtifactsService, type ArtifactChat } from "./service.js";
import { ChatArtifactStore, chatArtifactsSchema } from "./store.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const START = Date.parse("2026-12-01T10:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;
const A = "agent-a";
const B = "agent-b";

const roots: string[] = [];
const databases: DaemonDatabase[] = [];

afterEach(() => {
  vi.useRealTimers();
  for (const database of databases.splice(0)) database.close();
  for (const root of roots.splice(0)) removeTempDirSync(root);
});

function host() {
  const root = createTempDirSync("chat-artifacts-lifecycle-", { cleanup: "manual" });
  roots.push(root);
  const home = path.join(root, "home");
  const cwd = path.join(root, "project");
  const temporary = path.join(root, "temporary");
  for (const directory of [home, cwd, temporary]) mkdirSync(directory);
  const databasePath = path.join(home, "paseo.db");
  const state = {
    now: START,
    retentionDays: 5,
    chats: new Map<string, ArtifactChat>(),
    clock: START,
  };
  const chat = (id: string, overrides: Partial<ArtifactChat> = {}): ArtifactChat => ({
    id,
    cwd,
    archivedAt: null,
    internal: false,
    labels: {},
    ...overrides,
  });
  state.chats.set(A, chat(A));
  state.chats.set(B, chat(B));

  function open() {
    const database = openDaemonDatabase({
      path: databasePath,
      modules: [timelineSchema, chatArtifactsSchema],
      logger: createTestLogger(),
    });
    databases.push(database);
    const timeline = createStoredAgentTimeline(database);
    const service = new ChatArtifactsService({
      hostHome: home,
      temporaryDirectory: temporary,
      store: new ChatArtifactStore(database),
      timeline,
      getChat: async (agentId) => state.chats.get(agentId) ?? null,
      listChats: async () => [...state.chats.values()],
      retentionDays: () => state.retentionDays,
      warn: (error) => {
        throw error;
      },
      now: () => state.now,
    });
    return { database, timeline, service };
  }

  function file(name: string, content = `content of ${name}`): string {
    const target = path.join(cwd, name);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, content);
    return target;
  }

  async function say(timeline: AgentTimeline, agentId: string, ...items: AgentTimelineItem[]) {
    await timeline.open({ agentId });
    await timeline.append(
      { agentId },
      items.map((item) => {
        state.clock += 1000;
        return { item, provider: "claude", timestamp: new Date(state.clock).toISOString() };
      }),
    );
  }

  return { root, home, cwd, state, chat, open, file, say };
}

let call = 0;
const write = (filePath: string): AgentTimelineItem => ({
  type: "tool_call",
  callId: `call-${++call}`,
  name: "Write",
  status: "completed",
  error: null,
  detail: { type: "write", filePath },
});

describe("chat artifact link lifecycle", () => {
  it("withdraws live copy paths on close and publishes them again on reopen", async () => {
    const h = host();
    const { timeline, service } = h.open();
    const original = h.file("report.pdf", "same bytes");
    await h.say(timeline, A, write("report.pdf"));
    expect((await service.list(A)).artifacts).toHaveLength(1);

    unlinkSync(original);
    const [before] = (await service.list(A)).artifacts;
    expect(before!.availability).toBe("copy");
    const copyPath = before!.copyPath!;
    expect(existsSync(copyPath)).toBe(true);

    await service.handleLifecycle({ type: "closed", agentId: A });
    expect(existsSync(copyPath)).toBe(false);
    expect(readdirSync(path.join(h.home, "chat-artifacts")).length).toBeGreaterThan(0);

    // A closed chat exposes no live copy URL, but its record and private copy remain.
    h.state.chats.get(A)!.closed = true;
    expect((await service.list(A)).artifacts[0]).toMatchObject({ availability: "missing" });
    expect((await service.list(A)).artifacts[0]!.copyPath).toBeUndefined();

    // Reopening the chat restores the copy path from the host-kept copy.
    h.state.chats.get(A)!.closed = false;
    const [reopened] = (await service.list(A)).artifacts;
    expect(reopened).toMatchObject({ availability: "copy" });
    expect(existsSync(reopened!.copyPath!)).toBe(true);
  });

  it("keeps a shared copy while another live chat still holds it, then releases it", async () => {
    const h = host();
    const { timeline, service } = h.open();
    const original = h.file("shared.pdf", "shared bytes");
    await h.say(timeline, A, write("shared.pdf"));
    await h.say(timeline, B, write("shared.pdf"));
    expect((await service.list(A)).artifacts).toHaveLength(1);
    expect((await service.list(B)).artifacts).toHaveLength(1);
    unlinkSync(original);
    const copyA = (await service.list(A)).artifacts[0]!.copyPath!;
    const copyB = (await service.list(B)).artifacts[0]!.copyPath!;
    expect(copyA).not.toBe(copyB);
    expect(existsSync(copyA)).toBe(true);
    expect(existsSync(copyB)).toBe(true);

    await service.handleLifecycle({ type: "closed", agentId: A });
    expect(existsSync(copyA)).toBe(false);
    expect(existsSync(copyB)).toBe(true);
    expect((await service.list(B)).artifacts[0]).toMatchObject({ availability: "copy" });
    expect(readdirSync(path.join(h.home, "chat-artifacts"))).toHaveLength(1);

    await service.handleLifecycle({ type: "deleted", agentId: A });
    expect((await service.list(B)).artifacts[0]).toMatchObject({ availability: "copy" });
    expect(readdirSync(path.join(h.home, "chat-artifacts"))).toHaveLength(1);

    await service.handleLifecycle({ type: "deleted", agentId: B });
    expect((await service.list(B)).artifacts).toEqual([]);
    expect(readdirSync(path.join(h.home, "chat-artifacts"))).toEqual([]);
  });

  it("archive removal is event-driven, follows retention and is cancelled by unarchive", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(START);
    const h = host();
    const { timeline, service } = h.open();
    const original = h.file("report.pdf", "archived bytes");
    await h.say(timeline, A, write("report.pdf"));
    expect((await service.list(A)).artifacts).toHaveLength(1);
    unlinkSync(original);
    const copyPath = (await service.list(A)).artifacts[0]!.copyPath!;
    expect(existsSync(copyPath)).toBe(true);

    const archivedAt = new Date(START).toISOString();
    h.state.chats.set(A, h.chat(A, { archivedAt }));
    h.state.now = START;
    await service.handleLifecycle({ type: "archived", agentId: A });
    await service.handleLifecycle({ type: "unarchived", agentId: A });
    h.state.chats.set(A, h.chat(A, { archivedAt: null }));
    h.state.now = START + 6 * DAY;
    await vi.advanceTimersByTimeAsync(6 * DAY);
    await service.settled();
    expect((await service.list(A)).artifacts.map((item) => item.label)).toEqual(["report.pdf"]);

    const archivedNow = h.state.now;
    h.state.chats.set(A, h.chat(A, { archivedAt: new Date(archivedNow).toISOString() }));
    await service.handleLifecycle({ type: "archived", agentId: A });
    h.state.now = archivedNow + 4 * DAY;
    await vi.advanceTimersByTimeAsync(4 * DAY);
    await service.settled();
    expect((await service.list(A)).artifacts.map((item) => item.label)).toEqual(["report.pdf"]);
    expect(existsSync(copyPath)).toBe(true);

    h.state.now = archivedNow + 5 * DAY + 1;
    await vi.advanceTimersByTimeAsync(DAY);
    await service.settled();
    expect((await service.list(A)).artifacts).toEqual([]);
    expect(existsSync(copyPath)).toBe(false);
    expect(readdirSync(path.join(h.home, "chat-artifacts"))).toEqual([]);
    expect(existsSync(path.join(h.cwd, "report.pdf"))).toBe(false);
  });

  it("reconciles on start: deleted chats, past-due archives, closed chats and orphan copies", async () => {
    const h = host();
    const first = h.open();
    const original = h.file("report.pdf", "shared bytes");
    await h.say(first.timeline, A, write("report.pdf"));
    await h.say(first.timeline, B, write("report.pdf"));
    expect((await first.service.list(A)).artifacts).toHaveLength(1);
    expect((await first.service.list(B)).artifacts).toHaveLength(1);
    unlinkSync(original);
    const copyA = (await first.service.list(A)).artifacts[0]!.copyPath!;
    const copyB = (await first.service.list(B)).artifacts[0]!.copyPath!;
    expect(existsSync(copyA)).toBe(true);
    expect(existsSync(copyB)).toBe(true);
    await first.service.dispose();
    first.database.close();
    databases.splice(0);

    // Simulate changes while the host was down: B was deleted, A's copy is orphaned.
    h.state.chats.delete(B);
    const restarted = h.open();
    const orphanBlob = path.join(h.home, "chat-artifacts", "unused-hash");
    writeFileSync(orphanBlob, "orphan");
    await restarted.service.reconcile();
    expect(new ChatArtifactStore(restarted.database).list(B)).toEqual([]);
    expect(existsSync(copyB)).toBe(false);
    expect(existsSync(copyA)).toBe(true);
    expect(existsSync(orphanBlob)).toBe(false);
    expect((await restarted.service.list(A)).artifacts[0]).toMatchObject({ availability: "copy" });
  });

  it("treats an unknown or foreign-host chat as empty without touching local rows", async () => {
    const h = host();
    const { timeline, service } = h.open();
    h.file("local.pdf");
    await h.say(timeline, A, write("local.pdf"));
    await service.list(A);

    expect(await service.list("foreign-host-chat")).toEqual({ artifacts: [], cwd: null });
    expect(await service.remove("foreign-host-chat")).toEqual({ artifacts: [], cwd: null });
    await expect(service.close("foreign-host-chat")).resolves.toBeUndefined();
    await expect(service.purge("foreign-host-chat")).resolves.toBeUndefined();
    expect((await service.list(A)).artifacts.map((item) => item.label)).toEqual(["local.pdf"]);

    // A stale record for a chat that no longer exists is dropped on reconcile.
    h.state.chats.delete(A);
    await service.reconcile();
    expect(new ChatArtifactStore(databases[0]!).list(A)).toEqual([]);
  });

  it("wires close, archive, unarchive and delete through the one agent lifecycle hook", async () => {
    const h = host();
    const database = openDaemonDatabase({
      path: path.join(h.home, "paseo-hook.db"),
      modules: [timelineSchema, chatArtifactsSchema],
      logger: createTestLogger(),
    });
    databases.push(database);
    const timeline = createStoredAgentTimeline(database);
    const store = new ChatArtifactStore(database);
    const listeners: Array<(event: { type: string; agentId: string }) => Promise<void> | void> = [];
    let observe: ((event: unknown) => void) | null = null;
    const agentManager = {
      subscribe: (callback: (event: unknown) => void) => {
        observe = callback;
        return () => {};
      },
      subscribeAgentLifecycle: (callback: (event: { type: string; agentId: string }) => void) => {
        listeners.push(callback);
        return () => {};
      },
      getAgent: (agentId: string) =>
        agentId === A ? { id: A, cwd: h.cwd, internal: false, labels: {} } : null,
      listAgents: () => [{ id: A, cwd: h.cwd, internal: false, labels: {} }],
      setAgentStateDeletedListener: () => {},
    };
    const hostArtifacts = createHostChatArtifacts({
      paseoHome: h.home,
      database: database,
      timeline,
      agentManager: agentManager as never,
      agentStorage: { get: async () => null, listAll: async () => [] } as never,
      retentionDays: () => 5,
      logger: createTestLogger(),
    });
    h.file("report.pdf", "hook bytes");
    await h.say(timeline, A, write("report.pdf"));
    expect((await hostArtifacts.service.list(A)).artifacts).toHaveLength(1);
    unlinkSync(path.join(h.cwd, "report.pdf"));
    const copyPath = (await hostArtifacts.service.list(A)).artifacts[0]!.copyPath!;
    expect(copyPath).toBeTruthy();
    expect(listeners).toHaveLength(1);
    expect(observe).toBeTypeOf("function");
    expect(store.list(A)).toHaveLength(1);

    await listeners[0]!({ type: "closed", agentId: A });
    expect(existsSync(copyPath)).toBe(false);
    await listeners[0]!({ type: "deleted", agentId: A });
    expect(store.list(A)).toEqual([]);
    expect(readdirSync(path.join(h.home, "chat-artifacts"))).toEqual([]);
    await hostArtifacts.dispose();
  });
});
