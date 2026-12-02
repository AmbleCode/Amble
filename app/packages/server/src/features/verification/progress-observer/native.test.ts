import { expect, it } from "vitest";
import { createProgressToolAdapter, ProgressObserver, type ProgressToolResult } from "./index.js";
const scope = {
  computerId: "computer",
  projectId: "project",
  workspaceId: "workspace",
  agentId: "agent",
  runId: "run",
};
const source = { revision: "source", policyRevision: "policy" };
const identity = { eventId: "call", at: "2026-10-24T12:00:00Z", source };
it("maps actual known failures to opaque bounded keys and identifies changed output", () => {
  const adapt = createProgressToolAdapter();
  const row: ProgressToolResult = {
    name: "functions.exec_command",
    status: "failed",
    error: "private failure",
    detail: {
      type: "shell",
      command: "check --secret private-key",
      output: "private output",
      exitCode: 1,
    },
  };
  const first = adapt(row, identity),
    second = adapt(
      { ...row, detail: { ...row.detail, output: "new output" } },
      { ...identity, eventId: "call2" },
    );
  expect(JSON.stringify(first)).not.toMatch(/private|--secret/);
  expect(first[0]).toMatchObject({
    kind: "operation",
    outcome: "failed",
    operation: "Shell command",
    failureCode: "COMMAND_EXIT_NONZERO",
  });
  if (first[0]?.kind !== "operation" || second[0]?.kind !== "operation")
    throw new Error("expected operations");
  expect(first[0].operationKey).toBe(second[0].operationKey);
  expect(first[0].resultKey).not.toBe(second[0].resultKey);
  expect(createProgressToolAdapter()(row, identity)[0]).not.toEqual(first[0]);
});
it("ignores running tools, canceled tools, polling, unknown forms and oversized inputs", () => {
  const adapt = createProgressToolAdapter();
  const row: ProgressToolResult = {
    name: "exec",
    status: "completed",
    error: null,
    detail: { type: "shell", command: "check", output: "okay" },
  };
  expect(adapt({ ...row, status: "running" }, identity)).toEqual([]);
  expect(adapt({ ...row, status: "canceled" }, identity)).toEqual([]);
  expect(adapt({ ...row, name: "functions.write_stdin" }, identity)).toEqual([]);
  expect(adapt({ ...row, detail: { type: "unknown" } }, identity)).toEqual([]);
  expect(
    adapt({ ...row, detail: { ...row.detail, command: "x".repeat(65537) } }, identity),
  ).toEqual([]);
});
it("feeds actual provider failure rows into the observer and preserves useful read results", () => {
  const adapt = createProgressToolAdapter(),
    observer = new ProgressObserver({ current: () => true });
  observer.begin(scope, source);
  const row: ProgressToolResult = {
    name: "exec",
    status: "failed",
    error: null,
    detail: { type: "shell", command: "check", output: "check failed", exitCode: 1 },
  };
  for (let i = 0; i < 3; i++)
    for (const event of adapt(row, { ...identity, eventId: `failure${i}` }))
      observer.observe(scope, event);
  expect(observer.snapshot(scope)?.advisories[0]?.state).toBe("active");
  for (const event of adapt(
    {
      name: "read",
      status: "completed",
      error: null,
      detail: { type: "read", filePath: "src/file.ts", content: "new useful evidence" },
    },
    { ...identity, eventId: "read" },
  ))
    observer.observe(scope, event);
  expect(observer.snapshot(scope)?.advisories[0]?.state).toBe("resolved");
  observer.dispose();
});
it("detects actual nonzero command exits even when the provider tool itself completed", () => {
  const adapt = createProgressToolAdapter(),
    observer = new ProgressObserver({ current: () => true });
  observer.begin(scope, source);
  const row: ProgressToolResult = {
    name: "exec_command",
    status: "completed",
    error: null,
    detail: { type: "shell", command: "check", exitCode: 1, output: "failed assertion" },
  };
  for (let i = 0; i < 3; i++)
    for (const event of adapt(row, { ...identity, eventId: `nonzero${i}` }))
      observer.observe(scope, event);
  expect(observer.snapshot(scope)?.advisories[0]).toMatchObject({
    state: "active",
    failureCode: "COMMAND_EXIT_NONZERO",
  });
  const unknown = adapt(
    { ...row, detail: { ...row.detail, exitCode: null } },
    { ...identity, eventId: "unknown" },
  );
  expect(unknown[0]).toMatchObject({ outcome: "unknown", failureCode: null });
  observer.dispose();
});
