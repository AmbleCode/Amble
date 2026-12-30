import { expect, test } from "vitest";
import { createKeepsSteering } from "./keeps-steering.js";
import type { AgentReplySetting } from "./guidance.js";

test("always-steer covers notices and a subagent's messages to its parent, nothing else", () => {
  let setting: AgentReplySetting | undefined;
  const keeps = createKeepsSteering({
    setting: () => setting,
    parentOf: (agentId) => (agentId === "child" ? "parent" : null),
  });
  const message = (agentId: string) => ({ kind: "agent-message" as const, agentId });
  const notice = {
    kind: "agent-notification" as const,
    agentId: "child",
    event: "closed" as const,
  };
  expect(keeps("parent", notice)).toBe(true);
  expect(keeps("parent", message("child"))).toBe(true);
  expect(keeps("parent", message("peer"))).toBe(false);
  expect(keeps("other", message("child"))).toBe(false);
  expect(keeps("parent", null)).toBe(false);

  setting = "steer";
  expect(keeps("parent", notice)).toBe(false);
});
