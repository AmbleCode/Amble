import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { EventWorkflowService, type WorkflowPorts } from "./service.js";
import { createWorkflowPersistence } from "./persistence.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

test("real private journal roundtrip preserves review, bounded claims and key-order-independent compare/save", async () => {
  const directory = createTempDirSync("amble-workflow-store-", { cleanup: "manual" });
  try {
    const persistence = createWorkflowPersistence(join(directory, "state.json"));
    const ports: WorkflowPorts = {
      actorId: "authenticated-actor",
      scope: { projectId: "p", workspaceId: "w", scriptName: "s" },
      persistence,
      assertCurrent: async () => undefined,
      configuration: async () => ({
        hash: "a".repeat(64),
        provider: "codex",
        model: "model",
        mode: null,
      }),
      claim: () => ({ prompt: "exit 7" }),
      create: async () => undefined,
      persistLimits: async () => undefined,
      start: async () => undefined,
      find: async () => "started",
    };
    const service = new EventWorkflowService(ports);
    const reviewed = await service.review({
      conversationId: "reference",
      prompt: "Review violetbridge",
      runningSeconds: 3,
      reportedCostUsd: null,
    });
    await service.enable(true, reviewed.reviewed!.reviewHash);
    await service.observe({
      id: "b".repeat(64),
      executionId: "11111111-1111-4111-8111-111111111111",
      observedAt: 1,
      exitCode: 7,
      state: "review",
    });
    await expect(new EventWorkflowService(ports).snapshot()).resolves.toMatchObject({
      enabled: true,
      results: [{ state: "started" }],
    });
    expect(persistence.load()!.results).toHaveLength(1);
  } finally {
    removeTempDirSync(directory);
  }
});

test.each(["oversized", "corrupt", "unbounded", "duplicate"] as const)(
  "private journal fails closed for %s storage",
  (kind) => {
    const directory = createTempDirSync("amble-workflow-store-", { cleanup: "manual" });
    try {
      const filename = join(directory, "state.json");
      const result = {
        proposalId: "a".repeat(64),
        agentId: "11111111-1111-4111-8111-111111111111",
        requestIdentity: `event-workflow-${"a".repeat(64)}`,
        state: "claimed",
      };
      const state = {
        version: 1,
        binding: "b".repeat(64),
        enabled: false,
        reviewRequired: false,
        reviewed: null,
        results: kind === "unbounded" ? Array(101).fill(result) : [result, result],
      };
      let content = JSON.stringify(state);
      if (kind === "oversized") content = "x".repeat(65537);
      if (kind === "corrupt") content = "{";
      writeFileSync(filename, content);
      expect(() => createWorkflowPersistence(filename).load()).toThrow(
        "event_workflow_storage_failed",
      );
    } finally {
      removeTempDirSync(directory);
    }
  },
);
