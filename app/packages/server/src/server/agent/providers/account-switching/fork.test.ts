import { expect, test } from "vitest";
import { buildAccountForkContext } from "./index.js";
import { buildAgentForkContextAttachment } from "../../activity-curator.js";
import type { AgentTimelineRow } from "../../agent-timeline-store-types.js";

test("account changes use the exact bounded chat Fork owner without mutating history", () => {
  const rows: AgentTimelineRow[] = [
    { seq: 1, timestamp: "", item: { type: "user_message", text: "Old".repeat(100_000) } },
    {
      seq: 2,
      timestamp: "",
      item: { type: "assistant_message", text: "Finished the first step." },
    },
    { seq: 3, timestamp: "", item: { type: "user_message", text: "Keep my newest requirement." } },
  ];
  const original = structuredClone(rows);
  const fork = buildAccountForkContext(rows);
  expect(fork).toContain(buildAgentForkContextAttachment({ rows }).attachment.text);
  expect(fork).toContain("Keep my newest requirement.");
  expect(fork).toContain("Finished the first step.");
  expect(fork).toContain("[Earlier chat history omitted]");
  expect(fork.length).toBeLessThan(101_000);
  expect(rows).toEqual(original);
  expect(fork).not.toContain("provider limit or authentication failure");
});

test("Automatic recovery instructions stay outside historical data and the retried prompt", () => {
  const context = buildAccountForkContext([], { interruptedRequest: true });
  expect(context).toContain("do not repeat completed side effects");
  expect(context).toContain(
    "Request any unresolved approvals again through the normal permission flow",
  );
  expect(context.indexOf("provider limit or authentication failure")).toBeLessThan(
    context.indexOf("<amble_account_fork_context>"),
  );
});
