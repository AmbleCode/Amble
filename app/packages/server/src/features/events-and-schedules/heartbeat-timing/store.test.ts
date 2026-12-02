import { describe, expect, test } from "vitest";
import { AgentBackgroundWorkStore } from "../../../server/agent/background-work/index.js";

const T0 = "2026-10-06T10:00:00.000Z";
const T1 = "2026-10-06T10:05:00.000Z";

describe("heartbeat timing in the background-work store", () => {
  test("carries heartbeat timing and republishes when it changes", () => {
    const store = new AgentBackgroundWorkStore();
    const base = {
      agentId: "agent-a",
      namespace: "heartbeat" as const,
      id: "hb-1",
      kind: "heartbeat",
      description: "Status check",
      startedAt: T0,
      stop: async () => {},
    };

    const [first] = store.setDaemonBackgroundWork({ ...base, nextRunAt: T1 }) ?? [];
    expect(first).toMatchObject({ nextRunAt: T1 });
    expect(first).not.toHaveProperty("runInProgress");
    expect(store.setDaemonBackgroundWork({ ...base, nextRunAt: T1 })).toBeNull();
    expect(
      store.setDaemonBackgroundWork({ ...base, nextRunAt: T1, runInProgress: true })?.[0],
    ).toMatchObject({ nextRunAt: T1, runInProgress: true });
    expect(store.setDaemonBackgroundWork(base)?.[0]).not.toHaveProperty("nextRunAt");
  });
});
