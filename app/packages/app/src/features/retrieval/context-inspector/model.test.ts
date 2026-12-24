import { expect, test } from "vitest";
import type { Agent } from "@/stores/session-store";
import { inspectContext } from "./model";

const agent = {
  provider: "codex",
  model: "configured-model",
  runtimeInfo: {
    provider: "codex",
    model: "actual-model",
    sessionId: "session",
    extra: {
      "amble.runtimeInspection": {
        version: 1,
        sessionId: "session",
        observedAt: "2026-10-23T12:00:00.000Z",
        instructions: { status: "reported", sources: [{ scope: "project", label: "AGENTS.md" }] },
        tools: [],
        configuredTools: ["amble"],
      },
    },
  },
} as unknown as Agent;
test("runtime identity and configured model are distinct, without invented loading", () => {
  const inspected = inspectContext(agent);
  expect(inspected.model).toBe("actual-model");
  expect(inspected.modelSource).toBe("runtime");
  expect(inspected.evidence?.instructions.sources[0]?.label).toBe("AGENTS.md");
  expect(inspectContext({ ...agent, runtimeInfo: undefined }).modelSource).toBe("configured");
  expect(
    inspectContext({ ...agent, runtimeInfo: { ...agent.runtimeInfo!, sessionId: "other" } })
      .evidence,
  ).toBeNull();
  expect(
    inspectContext({ ...agent, runtimeInfo: { ...agent.runtimeInfo!, provider: "claude" } })
      .evidence,
  ).toBeNull();
  expect(inspectContext(null).modelSource).toBe("unknown");
});
test("last visible compaction is history evidence only", () => {
  expect(
    inspectContext(agent, [
      {
        kind: "compaction",
        id: "compact",
        status: "completed",
        timestamp: new Date("2026-10-23T12:00:00Z"),
      },
    ]).compaction?.status,
  ).toBe("completed");
  expect(inspectContext(agent).compaction).toBeNull();
  expect(
    inspectContext({ ...agent, labels: { "amble.context-handoff.state": "continued_here" } })
      .handoffState,
  ).toBe("continued_here");
  expect(
    inspectContext({ ...agent, labels: { "amble.context-handoff.state": "untrusted details" } })
      .handoffState,
  ).toBeNull();
});
