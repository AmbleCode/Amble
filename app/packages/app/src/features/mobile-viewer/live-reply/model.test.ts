import { describe, expect, it } from "vitest";
import { nextReplyChanges, type ReplyAgent, type ShownReply } from "./model";

function agent(id: string, patch: Partial<ReplyAgent> = {}): ReplyAgent {
  return {
    serverId: "host",
    id,
    title: id,
    status: "running",
    lastUserMessageAt: new Date(1_000),
    waiting: false,
    ...patch,
  };
}

function step(shown: ShownReply | null, agents: ReplyAgent[], now = 2_000) {
  return nextReplyChanges({ shown, agents, now });
}

describe("live reply", () => {
  it("follows a running chat and ignores delegated agents", () => {
    const result = step(null, [agent("child", { lastUserMessageAt: null }), agent("chat")]);
    expect(result.changes).toMatchObject([{ type: "start", reply: { agentId: "chat" } }]);
  });

  it("reports waiting on the person, then the finished reply", () => {
    const started = step(null, [agent("chat")]);
    const waiting = step(started.shown, [agent("chat", { waiting: true })]);
    expect(waiting.changes).toMatchObject([{ type: "update", reply: { phase: "waiting" } }]);
    const done = step(waiting.shown, [agent("chat", { status: "idle" })]);
    expect(done.changes).toMatchObject([{ type: "end", reply: { phase: "done" } }]);
    expect(done.shown).toBeNull();
  });

  it("says when a reply failed", () => {
    const started = step(null, [agent("chat")]);
    const failed = step(started.shown, [agent("chat", { status: "error" })]);
    expect(failed.changes).toMatchObject([{ type: "end", reply: { phase: "failed" } }]);
  });

  it("moves to a reply asked for after this one started", () => {
    const started = step(null, [agent("first")]);
    const moved = step(started.shown, [
      agent("first"),
      agent("second", { lastUserMessageAt: new Date(3_000) }),
    ]);
    expect(moved.changes.map((change) => [change.type, change.reply.agentId])).toEqual([
      ["end", "first"],
      ["start", "second"],
    ]);
  });

  it("keeps the last state while the computer is out of reach", () => {
    const started = step(null, [agent("chat")]);
    expect(step(started.shown, [])).toEqual({ shown: started.shown, changes: [] });
  });
});
