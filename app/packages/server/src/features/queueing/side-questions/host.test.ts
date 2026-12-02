import { expect, test, vi } from "vitest";
import type { AgentManager, ManagedAgent } from "../../../server/agent/agent-manager.js";
import { createAgentAssists } from "./host.js";
import type { SourceWorkerDependencies } from "../../models/remote-models/index.js";

function fixture() {
  const worker = {
    id: "worker",
    provider: "claude",
    config: { model: "worker-model" },
    cwd: "/approved",
    workspaceId: "w",
    persistence: { provider: "claude", sessionId: "worker-native" },
  } as ManagedAgent;
  const reviewer = {
    id: "reviewer",
    provider: "claude",
    config: { model: "review-model" },
    cwd: "/approved",
    workspaceId: "w",
    persistence: { provider: "claude", sessionId: "review-native" },
  } as ManagedAgent;
  const authorize = vi.fn(async () => ({ assertCanRun: () => {} }));
  const manager = {
    getAgent: (id: string) => ({ ...(id === "worker" ? worker : reviewer) }),
  } as AgentManager;
  const service = createAgentAssists(manager, {
    authorizeGoal: authorize,
    source: () => ({ assertAuthorized: () => {} }) as SourceWorkerDependencies,
  });
  return {
    worker,
    reviewer,
    service,
    authorize,
    settings: { agentId: "reviewer", model: "review-model", maxAttempts: 2 },
  };
}
test("a judge cannot approve its own agent or a copy of its native conversation", async () => {
  const f = fixture();
  await expect(
    f.service.validateJudge("worker", { ...f.settings, agentId: "worker" }),
  ).rejects.toThrow("AGENT_GOAL_JUDGE_NOT_INDEPENDENT");
  f.reviewer.persistence!.sessionId = f.worker.persistence!.sessionId;
  f.reviewer.provider = "different-provider-alias";
  await expect(f.service.validateJudge("worker", f.settings)).rejects.toThrow(
    "AGENT_GOAL_JUDGE_NOT_INDEPENDENT",
  );
  expect(f.authorize).not.toHaveBeenCalled();
});
test.each(["missing-native", "workspace", "model"])(
  "denies %s reviewer configuration",
  async (kind) => {
    const f = fixture();
    if (kind === "missing-native") f.reviewer.persistence = null;
    else if (kind === "workspace") f.reviewer.workspaceId = "other-project";
    else f.reviewer.config.model = "other-model";
    await expect(f.service.validateJudge("worker", f.settings)).rejects.toThrow(
      "AGENT_GOAL_JUDGE_NOT_INDEPENDENT",
    );
  },
);
test("admits only the separately configured source under current goal authority", async () => {
  const f = fixture();
  await f.service.validateJudge("worker", f.settings);
  expect(f.authorize).toHaveBeenCalledWith(f.reviewer, undefined);
});
