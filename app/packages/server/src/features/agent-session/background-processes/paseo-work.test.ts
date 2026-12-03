import { expect, test } from "vitest";
import { observeBackgroundProcesses } from "./paseo-work.js";

const shell = {
  id: "task-1",
  kind: "shell",
  description: "npm --secret=private",
  command: "npm test --secret=private",
  canStop: true,
  stopToken: "token-1",
  startedAt: "2026-11-15T00:00:00.000Z",
};

test("the previous-release projection lists shells only, with opaque ids and a content revision", () => {
  const input = {
    agentId: "agent-1",
    provider: "claude",
    items: [shell, { ...shell, id: "monitor", kind: "monitor", stopToken: "token-2" }],
  };
  const first = observeBackgroundProcesses(input);
  expect(first.snapshot.state).toBe("ready");
  expect(first.snapshot.items).toHaveLength(1);
  const item = first.snapshot.items[0]!;
  expect(item).toEqual({
    id: expect.any(String),
    label: expect.stringMatching(/^npm · /),
    canStop: true,
  });
  expect(JSON.stringify(first.snapshot)).not.toContain("task-1");
  expect(JSON.stringify(first.snapshot)).not.toContain("secret");
  expect(first.byPublicId.get(item.id)?.stopToken).toBe("token-1");
  expect(observeBackgroundProcesses(input).snapshot.revision).toBe(first.snapshot.revision);
  const changed = observeBackgroundProcesses({ ...input, items: [] });
  expect(changed.snapshot.revision).not.toBe(first.snapshot.revision);
});

test("Codex terminals and items without a stop token stay inspection-only here", () => {
  const codex = observeBackgroundProcesses({ agentId: "a", provider: "codex", items: [shell] });
  expect(codex.snapshot.items[0]!.canStop).toBe(false);
  const noToken = observeBackgroundProcesses({
    agentId: "a",
    provider: "claude",
    items: [{ ...shell, stopToken: undefined }],
  });
  expect(noToken.snapshot.items[0]!.canStop).toBe(false);
});
