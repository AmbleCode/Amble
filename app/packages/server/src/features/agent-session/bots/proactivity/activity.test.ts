import { describe, expect, test } from "vitest";
import type { AgentSubscriber } from "../../../../server/agent/agent-manager.js";
import { createLookActivity } from "./activity.js";

function setup() {
  let emit: AgentSubscriber = () => undefined;
  let now = 100;
  const said: string[] = [];
  const activity = createLookActivity(
    { subscribe: (callback) => ((emit = callback), () => undefined) },
    { now: () => now, said: (_agentId, text) => void said.push(text) },
  );
  const stream = (agentId: string, event: object) => {
    now += 1;
    emit({ type: "agent_stream", agentId, event } as never);
  };
  const item = (agentId: string, entry: object) =>
    stream(agentId, { type: "timeline", item: entry });
  return { activity, said, stream, item };
}

describe("look activity", () => {
  test("a look's own turn is not something happening, and its words are noted", () => {
    const h = setup();
    h.activity.begin("bot", "look:1:bot");
    h.item("bot", { type: "user_message", text: "[PROACTIVE LOOK] go" });
    h.item("bot", { type: "assistant_message", text: "Your flight " });
    h.item("bot", { type: "assistant_message", text: "moved." });
    h.stream("bot", { type: "turn_completed" });
    expect(h.activity.lastAt()).toBe(100);
    expect(h.said).toEqual(["Your flight moved."]);
  });

  test("messages, finished turns and notices count", () => {
    const h = setup();
    h.stream("chat", { type: "turn_completed" });
    expect(h.activity.lastAt()).toBe(101);
    h.item("chat", { type: "notification", message: "Page changed" });
    expect(h.activity.lastAt()).toBe(102);
    h.activity.begin("bot", "look:2:bot");
    h.item("bot", { type: "user_message", text: "what about lunch?" });
    h.item("bot", { type: "assistant_message", text: "Sure." });
    h.stream("bot", { type: "turn_completed" });
    expect(h.activity.lastAt()).toBe(103);
    expect(h.said).toEqual([]);
  });
});
