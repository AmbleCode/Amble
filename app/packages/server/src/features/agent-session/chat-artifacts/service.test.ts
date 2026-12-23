import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { SessionOutboundMessageSchema } from "@getpaseo/protocol/messages";
import type { AgentTimelineItem } from "../../../server/agent/agent-sdk-types.js";
import {
  createStoredAgentTimeline,
  timelineSchema,
  type AgentTimeline,
} from "../../../server/agent/timeline/index.js";
import { openDaemonDatabase, type DaemonDatabase } from "../../../server/database/index.js";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { localReference } from "./extract.js";
import { ChatArtifactsService, type ArtifactChat } from "./service.js";
import { ChatArtifactsSession } from "./session.js";
import { ChatArtifactStore, chatArtifactsSchema } from "./store.js";
import { createChatArtifactsToolBinding } from "./tool.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const AGENT = "agent-1";
const DAY = 24 * 60 * 60 * 1000;
const START = Date.parse("2026-12-01T10:00:00.000Z");

const roots: string[] = [];
const databases: DaemonDatabase[] = [];

afterEach(() => {
  for (const database of databases.splice(0)) database.close();
  for (const root of roots.splice(0)) removeTempDirSync(root);
});

function host() {
  const root = createTempDirSync("chat-artifacts-", { cleanup: "manual" });
  roots.push(root);
  const home = path.join(root, "home");
  const cwd = path.join(root, "project");
  const temporary = path.join(root, "temporary");
  for (const directory of [home, cwd, temporary]) mkdirSync(directory);
  const databasePath = path.join(home, "paseo.db");
  const state = {
    now: START,
    retentionDays: 5,
    chat: { id: AGENT, cwd, archivedAt: null, internal: false } as ArtifactChat | null,
    clock: START,
  };

  function open(modules = [timelineSchema, chatArtifactsSchema]) {
    const database = openDaemonDatabase({
      path: databasePath,
      modules,
      logger: createTestLogger(),
    });
    databases.push(database);
    const timeline = createStoredAgentTimeline(database);
    const service = new ChatArtifactsService({
      hostHome: home,
      temporaryDirectory: temporary,
      store: new ChatArtifactStore(database),
      timeline,
      getChat: async () => state.chat,
      listChats: async () => (state.chat ? [state.chat] : []),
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

  async function say(timeline: AgentTimeline, ...items: AgentTimelineItem[]) {
    await timeline.open({ agentId: AGENT });
    await timeline.append(
      { agentId: AGENT },
      items.map((item) => {
        state.clock += 1000;
        return { item, provider: "claude", timestamp: new Date(state.clock).toISOString() };
      }),
    );
  }

  return { root, home, cwd, temporary, state, open, file, say };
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
const patchAdd = (filePath: string): AgentTimelineItem => ({
  type: "tool_call",
  callId: `call-${++call}`,
  name: "apply_patch",
  status: "completed",
  error: null,
  detail: {
    type: "edit",
    filePath,
    unifiedDiff: `diff --git a/${filePath} b/${filePath}\n--- /dev/null\n+++ b/${filePath}\n+x`,
  },
});
const reply = (text: string): AgentTimelineItem => ({ type: "assistant_message", text });
const compaction: AgentTimelineItem = { type: "compaction", status: "completed" };
const providerSwitch: AgentTimelineItem = {
  type: "provider_switch",
  fromProvider: "claude",
  toProvider: "codex",
  fromModel: "a",
  toModel: "b",
  fromSessionId: "s1",
  toSessionId: null,
  context: { includedItems: 0, truncated: false, charCount: 0, budgetChars: 100_000 },
};

const labels = async (service: ChatArtifactsService) =>
  (await service.list(AGENT)).artifacts.map((artifact) => artifact.label);

describe("chat artifacts", () => {
  it("keeps one list through compaction, provider switch, a rebuilt history and a restart", async () => {
    const h = host();
    const first = h.open();
    h.file("report.pdf");
    h.file("src/app.ts");
    h.file("codex-notes.md");
    await h.say(first.timeline, write("report.pdf"), write("src/app.ts"));
    expect(await labels(first.service)).toEqual(["report.pdf", "app.ts"]);

    await h.say(first.timeline, compaction, ...Array.from({ length: 60 }, () => reply("work")));
    await h.say(first.timeline, providerSwitch, patchAdd("codex-notes.md"));
    const expected = ["report.pdf", "app.ts", "codex-notes.md"];
    expect(await labels(first.service)).toEqual(expected);

    // The history is replaced by what a compacted provider session still remembers.
    await first.timeline.delete({ agentId: AGENT });
    await h.say(first.timeline, reply("summary of earlier work"));
    expect(await labels(first.service)).toEqual(expected);

    first.database.close();
    databases.splice(0);
    const restarted = h.open();
    expect(await labels(restarted.service)).toEqual(expected);
  });

  it("records as a turn ends, without anyone opening the list", async () => {
    const h = host();
    const { timeline, service, database } = h.open();
    h.file("report.pdf");
    await h.say(timeline, write("report.pdf"));
    service.observe({
      type: "agent_stream",
      agentId: AGENT,
      event: { type: "turn_completed", provider: "claude" },
    });
    await service.settled();
    expect(new ChatArtifactStore(database).list(AGENT).map((entry) => entry.label)).toEqual([
      "report.pdf",
    ]);
  });

  it("lists links to real documents only, and never invents an entry", async () => {
    const h = host();
    const { timeline, service } = h.open();
    h.file("plan.md");
    h.file("src/app.ts");
    await h.say(
      timeline,
      reply(
        "See [the plan](plan.md), `src/app.ts`, [gone](gone.pdf), " +
          "[site](https://example.com/a.pdf) and `npm test`.",
      ),
      write("never-written.txt"),
    );
    expect(await labels(service)).toEqual(["plan.md"]);
  });

  it("never looks at a network path named in a reply", async () => {
    for (const value of ["\\\\server\\share\\a.pdf", "file:////server/share/a.pdf"]) {
      expect(localReference(value, false)).toBeNull();
    }
    expect(localReference("%5C%5Cserver%5Cshare%5Ca.pdf", true)).toBeNull();
    expect(localReference("C:\\work\\a.pdf", false)).toBe("C:\\work\\a.pdf");
  });

  it("records files shared into the chat, including inline images", async () => {
    const h = host();
    const { timeline, service } = h.open();
    const upload = path.join(h.home, "uploads", "u1", "data.csv");
    mkdirSync(path.dirname(upload), { recursive: true });
    writeFileSync(upload, "a,b");
    await h.say(timeline, {
      type: "user_message",
      text: "look",
      images: [{ data: Buffer.from("png-bytes").toString("base64"), mimeType: "image/png" }],
      attachments: [
        {
          type: "uploaded_file",
          id: "u1",
          fileName: "data.csv",
          mimeType: "text/csv",
          size: 3,
          path: upload,
        },
      ],
    });
    const { artifacts } = await service.list(AGENT);
    expect(artifacts.map((a) => [a.source, a.label, a.availability])).toEqual([
      ["image", "Screenshot.png", "copy"],
      ["upload", "data.csv", "original"],
    ]);
    expect(readFileSync(artifacts[0]!.copyPath!, "utf8")).toBe("png-bytes");
  });

  it("opens its own copy once the original is gone, within its limits", async () => {
    const h = host();
    const { timeline, service } = h.open();
    const outside = path.join(h.root, "outside.pdf");
    writeFileSync(outside, "not the chat's to copy");
    const kept = h.file("kept.pdf", "first");
    const big = h.file("big.zip", "x".repeat(20 * 1024 * 1024 + 1));
    const secret = h.file(".env", "TOKEN=1");
    await h.say(
      timeline,
      write("kept.pdf"),
      write("big.zip"),
      write(".env"),
      reply(`[outside](${outside.replace(/\\/g, "/")})`),
    );
    await service.list(AGENT);

    // A later edit refreshes the copy.
    writeFileSync(kept, "second");
    await h.say(timeline, {
      type: "tool_call",
      callId: "edit-1",
      name: "Edit",
      status: "completed",
      error: null,
      detail: { type: "edit", filePath: "kept.pdf" },
    });
    await service.list(AGENT);
    for (const target of [kept, big, secret, outside]) unlinkSync(target);

    const { artifacts } = await service.list(AGENT);
    expect(artifacts.map((a) => [a.label, a.availability])).toEqual([
      ["kept.pdf", "copy"],
      ["big.zip", "missing"],
      [".env", "missing"],
      ["outside.pdf", "missing"],
    ]);
    const copy = artifacts[0]!.copyPath!;
    expect(copy.startsWith(path.join(h.home, "uploads", "chat-artifacts"))).toBe(true);
    expect(readFileSync(copy, "utf8")).toBe("second");
  });

  it("copies files of chats that work inside the host's own folder, and nothing else there", async () => {
    const h = host();
    const { timeline, service } = h.open();
    const inHome = (...parts: string[]) => {
      const target = path.join(h.home, ...parts);
      mkdirSync(path.dirname(target), { recursive: true });
      writeFileSync(target, parts.at(-1)!);
      return target;
    };
    // Chats without a project, and Amble's worktrees, live under the host's folder.
    const chat = inHome("chat-workspaces", "Chats", "notes.md");
    const worktree = inHome("worktrees", "abc", "branch", "plan.md");
    const state = inHome("config.md");
    for (const [cwd, target] of [
      [path.dirname(chat), chat],
      [path.dirname(worktree), worktree],
      [h.home, state],
    ] as const) {
      h.state.chat = { id: AGENT, cwd, archivedAt: null, internal: false };
      await h.say(timeline, write(target));
      await service.list(AGENT);
    }
    for (const target of [chat, worktree, state]) unlinkSync(target);

    const { artifacts } = await service.list(AGENT);
    expect(artifacts.map((a) => [a.label, a.availability])).toEqual([
      ["notes.md", "copy"],
      ["plan.md", "copy"],
      ["config.md", "missing"],
    ]);
  });

  it("deletes an entry and its copy for good, never the project file", async () => {
    const h = host();
    const { timeline, service } = h.open();
    const target = h.file("report.pdf");
    h.file("other.pdf");
    await h.say(timeline, write("report.pdf"), write("other.pdf"));
    const [report] = (await service.list(AGENT)).artifacts;
    // Deleted a minute after the history above was written.
    h.state.now = START + 60_000;
    const left = await service.remove(AGENT, report!.id);
    expect(left.artifacts.map((a) => a.label)).toEqual(["other.pdf"]);
    expect(existsSync(target)).toBe(true);

    // Rebuilding the history does not bring it back; making it again does.
    await timeline.delete({ agentId: AGENT });
    h.state.clock = START;
    await h.say(timeline, write("report.pdf"));
    expect(await labels(service)).toEqual(["other.pdf"]);
    h.state.clock = START + 2 * DAY;
    await h.say(timeline, write("report.pdf"));
    expect(await labels(service)).toContain("report.pdf");

    await service.remove(AGENT);
    expect(await labels(service)).toEqual([]);
    expect(readdirSync(path.join(h.home, "chat-artifacts"))).toEqual([]);
    expect(existsSync(target)).toBe(true);
  });

  it("removes an archived chat's artifacts after the retention period only", async () => {
    const h = host();
    const { timeline, service } = h.open();
    const target = h.file("report.pdf");
    await h.say(timeline, write("report.pdf"));
    await service.list(AGENT);

    h.state.now = START + 400 * DAY;
    expect(await service.sweep()).toBe(0);

    h.state.chat = { ...h.state.chat!, archivedAt: new Date(h.state.now).toISOString() };
    h.state.now += 4 * DAY;
    expect(await service.sweep()).toBe(0);
    expect(await labels(service)).toEqual(["report.pdf"]);

    h.state.retentionDays = 0;
    h.state.now += 100 * DAY;
    expect(await service.sweep()).toBe(0);

    h.state.retentionDays = 5;
    expect(await service.sweep()).toBe(1);
    expect(await service.sweep()).toBe(0);
    expect(await labels(service)).toEqual([]);
    expect(readdirSync(path.join(h.home, "chat-artifacts"))).toEqual([]);
    expect(existsSync(target)).toBe(true);

    // Unarchiving later does not read the expired entries back from history.
    h.state.chat = { ...h.state.chat!, archivedAt: null };
    await timeline.delete({ agentId: AGENT });
    h.state.clock = START;
    await h.say(timeline, write("report.pdf"));
    expect(await labels(service)).toEqual([]);
  });

  it("removes everything with the chat, and leaves the project alone", async () => {
    const h = host();
    const { timeline, service, database } = h.open();
    const target = h.file("report.pdf");
    await h.say(timeline, write("report.pdf"));
    await service.list(AGENT);
    unlinkSync(target);
    const [entry] = (await service.list(AGENT)).artifacts;
    h.file("report.pdf");

    await service.purge(AGENT);
    expect(new ChatArtifactStore(database).list(AGENT)).toEqual([]);
    expect(existsSync(entry!.copyPath!)).toBe(false);
    expect(readdirSync(path.join(h.home, "chat-artifacts"))).toEqual([]);
    expect(existsSync(target)).toBe(true);
  });

  it("adds its tables to an existing database and recovers earlier chats", async () => {
    const h = host();
    const before = h.open([timelineSchema]);
    h.file("report.pdf");
    await h.say(before.timeline, write("report.pdf"), compaction, write("deleted-since.pdf"));
    before.database.close();
    databases.splice(0);

    const upgraded = h.open();
    expect(await labels(upgraded.service)).toEqual(["report.pdf"]);
    upgraded.database.close();
    databases.splice(0);

    // A daemon without this feature can still open the database.
    expect(() => h.open([timelineSchema])).not.toThrow();
  });

  it("tells the agent names and paths, not contents", async () => {
    const h = host();
    const { timeline, service } = h.open();
    h.file("report.pdf", "SECRET BODY");
    await h.say(timeline, write("report.pdf"), compaction);
    const result = await createChatArtifactsToolBinding({ service, callerAgentId: AGENT }).handler(
      {},
    );
    expect(result.structuredContent).toMatchObject({
      total: 1,
      artifacts: [{ name: "report.pdf", availability: "original" }],
    });
    expect(JSON.stringify(result)).not.toContain("SECRET BODY");
  });

  it("requires read access to list and write access to delete", async () => {
    const h = host();
    const { timeline, service } = h.open();
    h.file("report.pdf");
    await h.say(timeline, write("report.pdf"));
    const sent: unknown[] = [];
    const session = new ChatArtifactsSession({
      service,
      canRead: () => true,
      canWrite: () => false,
      emitForSource: (message) => sent.push(message),
    });
    await session.dispatch({
      type: "agent.artifacts.delete.request",
      requestId: "1",
      agentId: AGENT,
    });
    await session.dispatch({
      type: "agent.artifacts.list.request",
      requestId: "2",
      agentId: AGENT,
    });
    // Both replies must survive the wire schema an app validates them against.
    for (const message of sent) {
      expect(SessionOutboundMessageSchema.safeParse(message).success).toBe(true);
    }
    expect(sent).toMatchObject([
      { payload: { error: "CHAT_ARTIFACTS_DENIED", artifacts: [] } },
      { payload: { error: null, artifacts: [{ label: "report.pdf" }] } },
    ]);
  });
});
