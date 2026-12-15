import { describe, expect, it } from "vitest";
import type { DotChat } from "../model";
import { interpolate } from "../kit/strings/catalogue";
import { botStatusOf, unseenRunOf, type BotRun, type RunFlags } from "./bot-status";

function chat(
  draftId: string,
  dotId: string,
  title: string,
  patch: Partial<DotChat> = {},
): DotChat {
  return {
    draftId,
    dotId,
    pageId: null,
    title,
    createdAt: 1_000,
    serverId: "desk",
    workspaceId: null,
    agentId: `agent-${draftId}`,
    ...patch,
  };
}

const t = interpolate;
const statusOf = (input: Omit<Parameters<typeof botStatusOf>[0], "t">) =>
  botStatusOf({ ...input, t });

const chats = [chat("c1", "writer", "Weekly report"), chat("c2", "scout", "Prices")];
const none = () => false;
const c1Runs = (row: DotChat) => row.draftId === "c1";

describe("a Bot's status line and dot", () => {
  it("is ready, with no dot, when nothing runs and nothing waits", () => {
    expect(
      statusOf({ botId: "writer", name: "Writer", waiting: undefined, chats, running: none }),
    ).toEqual({
      line: "Ready when you are",
      bucket: null,
    });
  });

  it("names the chat it is working on, with the running dot", () => {
    expect(
      statusOf({ botId: "writer", name: "Writer", waiting: undefined, chats, running: c1Runs }),
    ).toEqual({ line: "Working on Weekly report…", bucket: "running" });
    // Another Bot's running chat is not this Bot's work.
    expect(
      statusOf({ botId: "scout", name: "Scout", waiting: undefined, chats, running: c1Runs }),
    ).toEqual({ line: "Ready when you are", bucket: null });
  });

  it("puts what waits on the person first, with the waiting dot", () => {
    expect(
      statusOf({
        botId: "writer",
        name: "Writer",
        waiting: { approvals: 2, questions: 1 },
        chats,
        running: c1Runs,
      }),
    ).toEqual({ line: "Ready to review · 2 approvals", bucket: "needs_input" });
    expect(
      statusOf({
        botId: "writer",
        name: "Writer",
        waiting: { approvals: 0, questions: 1 },
        chats,
        running: none,
      }),
    ).toEqual({ line: "Needs your input · 1 question", bucket: "needs_input" });
  });

  it("leaves archived chats out of what it is working on", () => {
    const archived = [chat("c1", "writer", "Old", { archivedAt: 2_000 })];
    expect(
      statusOf({
        botId: "writer",
        name: "Writer",
        waiting: undefined,
        chats: archived,
        running: c1Runs,
      }),
    ).toEqual({ line: "Ready when you are", bucket: null });
  });
});

function marked(
  attentionReason: RunFlags["attentionReason"],
  at = 1_000,
  patch: Partial<RunFlags> = {},
): RunFlags {
  return { requiresAttention: true, attentionReason, attentionTimestamp: new Date(at), ...patch };
}

const three = [
  chat("c1", "writer", "Weekly report"),
  chat("c2", "writer", "Prices"),
  chat("c3", "writer", "Inbox"),
];
const unseenWith = (flags: Record<string, RunFlags>, list = three) =>
  unseenRunOf("writer", list, (row) => flags[row.draftId]);

describe("a Bot's unseen run", () => {
  it("reports a finish and a failure the host marked unread, and nothing else", () => {
    expect(unseenWith({})).toBeNull();
    expect(unseenWith({ c1: marked("finished") })).toMatchObject({ outcome: "finished" });
    expect(unseenWith({ c1: marked("error") })).toMatchObject({ outcome: "failed" });
    // A permission request is what the Bot is waiting on, not a run that ended.
    expect(unseenWith({ c1: marked("permission") })).toBeNull();
    expect(unseenWith({ c1: marked(null) })).toBeNull();
    // Once read, the mark is off and the run is not reported again.
    expect(unseenWith({ c1: { requiresAttention: false, attentionReason: null } })).toBeNull();
  });

  it("puts a failure before a later finish, and the latest first among the same outcome", () => {
    expect(unseenWith({ c1: marked("error", 1_000), c2: marked("finished", 9_000) })).toMatchObject(
      { outcome: "failed", chat: { draftId: "c1" } },
    );
    expect(
      unseenWith({ c1: marked("finished", 5_000), c3: marked("finished", 7_000) }),
    ).toMatchObject({ chat: { draftId: "c3" }, at: 7_000 });
  });

  it("leaves out archived chats, archived agents and other Bots' chats", () => {
    const archivedChat = [chat("c1", "writer", "Old", { archivedAt: 2_000 })];
    expect(unseenWith({ c1: marked("finished") }, archivedChat)).toBeNull();
    expect(unseenWith({ c1: marked("finished", 1, { archivedAt: new Date() }) })).toBeNull();
    expect(unseenRunOf("scout", three, () => marked("finished"))).toBeNull();
  });
});

describe("a Bot's status line with an unseen run", () => {
  const failed: BotRun = { outcome: "failed", chat: three[0]!, at: 1 };
  const finished: BotRun = { outcome: "finished", chat: three[1]!, at: 1 };
  const base = { botId: "writer", name: "Writer", waiting: undefined, chats: three, running: none };

  it("names the chat that finished or failed, with that state's dot", () => {
    expect(statusOf({ ...base, unseen: finished })).toEqual({
      line: "Finished · Prices",
      bucket: "attention",
    });
    expect(statusOf({ ...base, unseen: failed })).toEqual({
      line: "Failed · Weekly report",
      bucket: "failed",
    });
    const untitled = { ...finished, chat: chat("c9", "writer", "  ") };
    expect(statusOf({ ...base, unseen: untitled }).line).toBe("Finished");
    expect(statusOf({ ...base, unseen: { ...untitled, outcome: "failed" } }).line).toBe("Failed");
  });

  it("ranks waiting over failed, failed over working and working over finished", () => {
    const waiting = { approvals: 1, questions: 0 };
    expect(statusOf({ ...base, waiting, unseen: failed }).bucket).toBe("needs_input");
    expect(statusOf({ ...base, running: c1Runs, unseen: failed }).bucket).toBe("failed");
    expect(statusOf({ ...base, running: c1Runs, unseen: finished })).toEqual({
      line: "Working on Weekly report…",
      bucket: "running",
    });
  });
});
