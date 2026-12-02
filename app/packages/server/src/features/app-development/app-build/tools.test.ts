import { expect, test, vi } from "vitest";
import {
  APP_BUILD_LABEL,
  readAppBuildRecord,
  type AppBuildProgress,
} from "@getpaseo/protocol/app-build";
import { registerAppBuildTools } from "./index.js";
import type { PaseoToolDefinition } from "../../../server/agent/tools/types.js";

const state: AppBuildProgress = {
  approach: "automatic",
  phase: "planning",
  summary: "Preparing a habit tracker",
  requirements: [{ id: "save", title: "Habits survive a reload", status: "pending" }],
};

function fixture(workspaceId: string | undefined = "workspace-a") {
  const caller = {
    id: "agent-a",
    workspaceId,
    labels: { retained: "user label" } as Record<string, string>,
  };
  let tool: PaseoToolDefinition;
  let lock = Promise.resolve();
  const updateLabels = vi.fn(
    (id: string, update: (labels: Readonly<Record<string, string>>) => Record<string, string>) => {
      const mutation = lock.then(async () => {
        expect(id).toBe(caller.id);
        caller.labels = { ...caller.labels, ...update(caller.labels) };
        return undefined;
      });
      lock = mutation.catch(() => undefined);
      return mutation;
    },
  );
  registerAppBuildTools({
    registerTool: (name, config, handler) => {
      tool = { name, ...config, handler };
    },
    resolveCaller: () => caller,
    updateLabels,
  });
  return { caller, updateLabels, call: (input: unknown) => tool.handler(input, {}) };
}

test("status is self-scoped, readable to text-only providers, and preserves other labels", async () => {
  const f = fixture();
  expect((await f.call({})).structuredContent).toEqual({ record: null });
  expect(f.updateLabels).not.toHaveBeenCalled();
  const saved = await f.call({ expectedRevision: 0, state });
  expect(saved.structuredContent).toEqual({ record: { version: 1, revision: 1, state } });
  expect(JSON.parse(saved.content[0]!.text!)).toEqual(saved.structuredContent);
  expect(f.caller.labels.retained).toBe("user label");
  expect((await f.call({})).structuredContent).toEqual(saved.structuredContent);
  await expect(f.call({ agentId: "agent-b", expectedRevision: 1, state })).rejects.toThrow();
});

test("missing caller workspace and a stale revision cannot mutate progress", async () => {
  const missing = fixture();
  missing.caller.workspaceId = undefined;
  await expect(missing.call({ expectedRevision: 0, state })).rejects.toThrow(
    "APP_BUILD_WORKSPACE_REQUIRED",
  );
  expect(missing.updateLabels).not.toHaveBeenCalled();
  const f = fixture();
  await f.call({ expectedRevision: 0, state });
  await expect(
    f.call({ expectedRevision: 0, state: { ...state, summary: "Stale update" } }),
  ).rejects.toThrow("APP_BUILD_REVISION_CONFLICT");
  expect(readAppBuildRecord(f.caller.labels)?.state.summary).toBe(state.summary);
});

test("concurrent saves compare revisions under the same metadata lock", async () => {
  const f = fixture();
  const outcomes = await Promise.allSettled([
    f.call({ expectedRevision: 0, state }),
    f.call({ expectedRevision: 0, state: { ...state, summary: "Competing save" } }),
  ]);
  expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
  expect(outcomes.filter((outcome) => outcome.status === "rejected")).toHaveLength(1);
  expect(readAppBuildRecord(f.caller.labels)?.revision).toBe(1);
});

test("unchecked completion is rejected before storage", async () => {
  const f = fixture();
  await expect(
    f.call({ expectedRevision: 0, state: { ...state, phase: "ready-for-review" } }),
  ).rejects.toThrow();
  expect(f.updateLabels).not.toHaveBeenCalled();
  expect(f.caller.labels[APP_BUILD_LABEL]).toBeUndefined();
});
