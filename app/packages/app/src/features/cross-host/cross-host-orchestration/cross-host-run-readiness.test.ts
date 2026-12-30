import { describe, expect, test } from "vitest";
import {
  canDispatchCrossHostRun,
  createCrossHostTaskId,
  resolveCrossHostDisabledReason,
  resolveCrossHostMainModel,
  resolveCrossHostPrimaryLabel,
  resolveCrossHostRunAssignments,
  resolveCrossHostRunBlocker,
  resolveCrossHostRunIdentity,
  resolveCrossHostRunReadiness,
} from "./cross-host-run-readiness";
import type { CrossHostTarget } from "./types";

// A t() that echoes its key keeps these assertions about ordering and naming
// rather than about the English copy, which the locale files own.
const t = ((key: string, values?: Record<string, unknown>) =>
  values ? `${key}:${JSON.stringify(values)}` : key) as unknown as Parameters<
  typeof resolveCrossHostPrimaryLabel
>[1];

const TARGETS: CrossHostTarget[] = [
  { serverId: "worker", models: [{ provider: "codex", model: "worker-model" }] },
  { serverId: "planner", models: [] },
];

function readiness(overrides: Partial<Parameters<typeof resolveCrossHostRunReadiness>[0]> = {}) {
  return resolveCrossHostRunReadiness({
    state: { status: "idle" },
    runIdentity: null,
    inputKey: "key",
    targets: TARGETS,
    eligibleOnlineIds: ["worker", "planner"],
    mode: "orchestrate",
    canChooseOrchestrator: true,
    orchestratorRef: { provider: "codex", model: "planner-model" },
    mainModelUnavailable: false,
    hasTask: true,
    isPreflighting: false,
    isPlanning: false,
    ...overrides,
  });
}

describe("resolveCrossHostMainModel", () => {
  const agent = { provider: "codex", model: "chat-model" };
  const draft = { provider: "claude", model: "opus" };

  test("the agent in use is the orchestrator, whatever the message box holds", () => {
    expect(resolveCrossHostMainModel(agent, draft)).toEqual(agent);
  });

  test("a chat with no agent yet plans with the message box's model", () => {
    expect(resolveCrossHostMainModel(null, draft)).toEqual(draft);
  });

  test("uses the model the agent reports, and none without an agent or model", () => {
    expect(
      resolveCrossHostMainModel(
        { provider: "codex", model: null, runtimeInfo: { model: "reported-model" } },
        null,
      ),
    ).toEqual({ provider: "codex", model: "reported-model" });
    expect(resolveCrossHostMainModel(null, null)).toBeNull();
    expect(resolveCrossHostMainModel({ provider: "codex", model: null }, null)).toBeNull();
  });
});

describe("resolveCrossHostPrimaryLabel", () => {
  test("names the outcome of the next press", () => {
    expect(
      resolveCrossHostPrimaryLabel(
        {
          isPlanning: false,
          isRunning: false,
          isComplete: false,
          isRetry: false,
          isOrchestrate: true,
          hasPlan: false,
          targetCount: 2,
        },
        t,
      ),
    ).toContain("plan");
    expect(
      resolveCrossHostPrimaryLabel(
        {
          isPlanning: false,
          isRunning: false,
          isComplete: false,
          isRetry: false,
          isOrchestrate: true,
          hasPlan: true,
          targetCount: 2,
        },
        t,
      ),
    ).toContain("runPlan");
  });

  test("a broadcast names the computers it will start on", () => {
    expect(
      resolveCrossHostPrimaryLabel(
        {
          isPlanning: false,
          isRunning: false,
          isComplete: false,
          isRetry: false,
          isOrchestrate: false,
          hasPlan: false,
          targetCount: 3,
        },
        t,
      ),
    ).toContain('{"count":3}');
  });

  test("run state outranks the mode's own label", () => {
    const base = {
      isPlanning: false,
      isRunning: false,
      isComplete: false,
      isRetry: false,
      isOrchestrate: true,
      hasPlan: false,
      targetCount: 1,
    };
    expect(resolveCrossHostPrimaryLabel({ ...base, isPlanning: true }, t)).toContain("planning");
    expect(resolveCrossHostPrimaryLabel({ ...base, isRunning: true }, t)).toContain("running");
    expect(resolveCrossHostPrimaryLabel({ ...base, isComplete: true }, t)).toContain("runComplete");
    expect(resolveCrossHostPrimaryLabel({ ...base, isRetry: true }, t)).toContain("retryFailed");
  });
});

describe("resolveCrossHostDisabledReason", () => {
  const ready = {
    isComplete: false,
    hasComputers: true,
    targetCount: 2,
    hasTask: true,
    isOverWorkerLimit: false,
    hasIneligibleTarget: false,
    isOrchestrate: false,
    planningStatusText: null,
    hasCoordinatorModel: true,
    coordinatorModelUnavailable: false,
  };

  test("a runnable configuration has no reason to show", () => {
    expect(resolveCrossHostDisabledReason(ready, t)).toBeNull();
  });

  test("reports the first unmet requirement in reading order", () => {
    expect(resolveCrossHostDisabledReason({ ...ready, hasComputers: false }, t)).toContain(
      "crossHost.empty",
    );
    expect(resolveCrossHostDisabledReason({ ...ready, targetCount: 0 }, t)).toContain("noTargets");
    expect(resolveCrossHostDisabledReason({ ...ready, hasTask: false }, t)).toContain(
      "taskRequired",
    );
    expect(
      resolveCrossHostDisabledReason({ ...ready, hasTask: false, targetCount: 0 }, t),
    ).toContain("noTargets");
    expect(resolveCrossHostDisabledReason({ ...ready, isOverWorkerLimit: true }, t)).toContain(
      "workerLimit",
    );
    expect(resolveCrossHostDisabledReason({ ...ready, hasIneligibleTarget: true }, t)).toContain(
      "targetsUnavailable",
    );
    expect(resolveCrossHostDisabledReason({ ...ready, isComplete: true }, t)).toContain(
      "runCompleteHint",
    );
  });

  test("a coordinator run explains the coordinator, never the missing workspace", () => {
    expect(
      resolveCrossHostDisabledReason(
        { ...ready, isOrchestrate: true, planningStatusText: "offline" },
        t,
      ),
    ).toBe("offline");
    expect(
      resolveCrossHostDisabledReason(
        { ...ready, isOrchestrate: true, hasCoordinatorModel: false },
        t,
      ),
    ).toContain("chooseMainModel");
    expect(
      resolveCrossHostDisabledReason(
        { ...ready, isOrchestrate: true, coordinatorModelUnavailable: true },
        t,
      ),
    ).toContain("mainModelUnavailable");
    // A missing workspace leaves the primary enabled, so it is never a reason here.
    expect(resolveCrossHostDisabledReason({ ...ready, isOrchestrate: true }, t)).toBeNull();
  });
});

describe("resolveCrossHostRunBlocker", () => {
  const runnable = {
    isComplete: false,
    hasComputers: true,
    targetCount: 2,
    hasTask: true,
    isOverWorkerLimit: false,
    hasIneligibleTarget: false,
    isOrchestrate: false,
    planningStatusText: null,
    hasCoordinatorModel: true,
    coordinatorModelUnavailable: false,
  };

  test("a runnable run has no blocker", () => {
    expect(
      resolveCrossHostRunBlocker(
        { canRun: true, attachmentsUnsupportedReason: null, readiness: runnable },
        t,
      ),
    ).toBeNull();
  });

  test("an uncarryable attachment outranks every other reason", () => {
    // Otherwise the run dispatches a plan that silently lost the screenshots.
    expect(
      resolveCrossHostRunBlocker(
        {
          canRun: false,
          attachmentsUnsupportedReason: "orchestrate.attachmentsUnsupported",
          readiness: { ...runnable, hasTask: false, hasComputers: false },
        },
        t,
      ),
    ).toBe("orchestrate.attachmentsUnsupported");
  });

  test("the attachment reason blocks a run that is otherwise ready", () => {
    expect(
      resolveCrossHostRunBlocker(
        {
          canRun: true,
          attachmentsUnsupportedReason: "orchestrate.attachmentsUnsupported",
          readiness: runnable,
        },
        t,
      ),
    ).toBe("orchestrate.attachmentsUnsupported");
  });

  test("readiness still explains the run when nothing above it applies", () => {
    expect(
      resolveCrossHostRunBlocker(
        {
          canRun: false,
          attachmentsUnsupportedReason: null,
          readiness: { ...runnable, targetCount: 0 },
        },
        t,
      ),
    ).toContain("noTargets");
  });
});

describe("resolveCrossHostRunReadiness", () => {
  test("a coordinator run needs a reachable coordinator and a usable model", () => {
    expect(readiness().canRun).toBe(true);
    expect(readiness({ canChooseOrchestrator: false }).canRun).toBe(false);
    expect(readiness({ orchestratorRef: null }).canRun).toBe(false);
    expect(readiness({ mainModelUnavailable: true }).canRun).toBe(false);
    // The same gaps do not block a broadcast.
    expect(
      readiness({ mode: "broadcast", canChooseOrchestrator: false, orchestratorRef: null }).canRun,
    ).toBe(true);
  });

  test("an ineligible, over-limit, taskless or empty run cannot dispatch", () => {
    expect(readiness({ eligibleOnlineIds: ["worker"] }).canRun).toBe(false);
    expect(
      readiness({
        targets: Array.from({ length: 9 }, () => ({
          serverId: "worker",
          models: [
            { provider: "codex", model: "a" },
            { provider: "codex", model: "b" },
          ],
        })),
      }).canRun,
    ).toBe(false);
    expect(readiness({ hasTask: false }).canRun).toBe(false);
    expect(readiness({ targets: [] }).canRun).toBe(false);
    expect(readiness({ isPlanning: true }).canRun).toBe(false);
    expect(readiness({ isPreflighting: true }).canRun).toBe(false);
  });

  test("counts one helper per computer even without a saved model", () => {
    expect(readiness().workerCount).toBe(2);
  });

  test("a finished run waits for Start another run", () => {
    const outcome = {
      status: "done" as const,
      results: [
        {
          serverId: "worker",
          slot: 0,
          status: "dispatched" as const,
          agentId: "a",
          provider: "codex",
          model: "m",
        },
        {
          serverId: "planner",
          slot: 0,
          status: "dispatched" as const,
          agentId: "b",
          provider: "codex",
          model: "m",
        },
      ],
      problems: [],
    };
    const finished = readiness({ state: outcome, runIdentity: { inputKey: "key", taskId: "run" } });
    expect(finished.currentRunDone).toBe(true);
    expect(finished.isComplete).toBe(true);
    expect(finished.canRun).toBe(false);
    // Results from an older run never block the inputs that replaced them.
    const stale = readiness({
      state: outcome,
      runIdentity: { inputKey: "other", taskId: "run" },
    });
    expect(stale.currentRunDone).toBe(false);
    expect(stale.isComplete).toBe(false);
    expect(stale.canRun).toBe(true);
  });
});

describe("cross-host run identity and assignments", () => {
  test("a reviewed run keeps its id while its inputs hold", () => {
    const first = resolveCrossHostRunIdentity(null, "key");
    expect(resolveCrossHostRunIdentity(first, "key")).toBe(first);
    expect(resolveCrossHostRunIdentity(first, "other").taskId).not.toBe(first.taskId);
  });

  test("each run gets a distinct id", () => {
    expect(createCrossHostTaskId()).not.toBe(createCrossHostTaskId());
  });

  test("a broadcast sends the task itself; a coordinator run sends reviewed assignments", () => {
    const planned = [{ serverId: "worker", prompt: "Inspect Windows behavior" }];
    expect(resolveCrossHostRunAssignments("broadcast", null, TARGETS, "Do the work")).toEqual([
      { serverId: "worker", prompt: "Do the work" },
      { serverId: "planner", prompt: "Do the work" },
    ]);
    expect(resolveCrossHostRunAssignments("orchestrate", planned, TARGETS, "Do the work")).toBe(
      planned,
    );
    expect(resolveCrossHostRunAssignments("orchestrate", null, TARGETS, "Do the work")).toEqual([]);
  });

  test("dispatch needs a computer, a task, and no run already in flight", () => {
    expect(
      canDispatchCrossHostRun({
        targetCount: 1,
        hasTask: true,
        isRunning: false,
        isPlanning: false,
      }),
    ).toBe(true);
    expect(
      canDispatchCrossHostRun({
        targetCount: 0,
        hasTask: true,
        isRunning: false,
        isPlanning: false,
      }),
    ).toBe(false);
    expect(
      canDispatchCrossHostRun({
        targetCount: 1,
        hasTask: false,
        isRunning: false,
        isPlanning: false,
      }),
    ).toBe(false);
    expect(
      canDispatchCrossHostRun({
        targetCount: 1,
        hasTask: true,
        isRunning: true,
        isPlanning: false,
      }),
    ).toBe(false);
    expect(
      canDispatchCrossHostRun({
        targetCount: 1,
        hasTask: true,
        isRunning: false,
        isPlanning: true,
      }),
    ).toBe(false);
  });
});
