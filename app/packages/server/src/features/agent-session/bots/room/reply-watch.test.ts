import { describe, expect, it } from "vitest";
import type { AgentManagerEvent } from "../../../../server/agent/agent-manager.js";
import { watchReplies, type WatchedReply } from "./reply-watch.js";

function harness() {
  let callback: (event: AgentManagerEvent) => void = () => {};
  const replies: WatchedReply[] = [];
  const stop = watchReplies(
    (cb) => {
      callback = cb;
      return () => {};
    },
    (reply) => replies.push(reply),
  );
  const state = (id: string, run: string | null) =>
    callback({ type: "agent_state", agent: { id, activeForegroundTurnId: run } } as never);
  const stream = (agentId: string, event: Record<string, unknown>) =>
    callback({ type: "agent_stream", agentId, event } as never);
  const say = (agentId: string, text: string) =>
    stream(agentId, { type: "timeline", item: { type: "assistant_message", text } });
  return { replies, stop, state, stream, say };
}

describe("reply watch", () => {
  it("hands on the text of the turn that finished, against the run the host reported", () => {
    const h = harness();
    h.state("a", "run-1");
    h.stream("a", { type: "turn_started" });
    h.say("a", "Hello ");
    h.say("a", "@Bea, go.");
    h.stream("a", { type: "turn_completed" });
    expect(h.replies).toEqual([{ agentId: "a", runId: "run-1", text: "Hello @Bea, go." }]);
  });

  it("joins separate messages of a turn and ignores other timeline items between them", () => {
    const h = harness();
    h.state("a", "run-1");
    h.stream("a", { type: "turn_started" });
    h.say("a", "One");
    h.stream("a", { type: "timeline", item: { type: "tool_call" } });
    h.say("a", "Two");
    h.stream("a", { type: "turn_completed" });
    expect(h.replies[0]!.text).toBe("One\n\nTwo");
  });

  it("never reads an earlier reply for a turn that wrote none", () => {
    const h = harness();
    h.state("a", "run-1");
    h.stream("a", { type: "turn_started" });
    h.say("a", "@Bea, go.");
    h.stream("a", { type: "turn_completed" });
    h.state("a", "run-2");
    h.stream("a", { type: "turn_started" });
    h.stream("a", { type: "turn_completed" });
    expect(h.replies).toHaveLength(1);
  });

  it("does not read a replayed turn with no live run, or the same run twice", () => {
    const h = harness();
    h.stream("a", { type: "turn_started" });
    h.say("a", "@Bea, old.");
    h.stream("a", { type: "turn_completed" });
    expect(h.replies).toHaveLength(0);
    h.state("a", "run-1");
    h.stream("a", { type: "turn_started" });
    h.say("a", "@Bea, new.");
    h.stream("a", { type: "turn_completed" });
    h.stream("a", { type: "turn_completed" });
    expect(h.replies).toHaveLength(1);
  });

  it("keeps agents apart and bounds a very long reply", () => {
    const h = harness();
    h.state("a", "ra");
    h.state("b", "rb");
    h.stream("a", { type: "turn_started" });
    h.stream("b", { type: "turn_started" });
    h.say("a", "from a");
    h.say("b", "x".repeat(100_000));
    h.say("b", "y".repeat(100_000));
    h.stream("a", { type: "turn_completed" });
    h.stream("b", { type: "turn_completed" });
    expect(h.replies[0]).toMatchObject({ agentId: "a", text: "from a" });
    expect(h.replies[1]!.text.length).toBeLessThanOrEqual(20_000);
  });
});
