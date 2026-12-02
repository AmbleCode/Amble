import { expect, test } from "vitest";
import { FileCheckpointRequestSchema, FileCheckpointResultSchema } from "./file-checkpoints.js";
const base = {
  type: "fs.file.checkpoint.request",
  requestId: "test",
  cwd: "/project",
  path: "main.ts",
};
const checkpointId = "550e8400-e29b-41d4-a716-446655440000";
test("restores require an explicit current revision and opaque checkpoint ID", () => {
  expect(
    FileCheckpointRequestSchema.safeParse({
      ...base,
      operation: { action: "restore", checkpointId },
    }).success,
  ).toBe(false);
  expect(
    FileCheckpointRequestSchema.safeParse({
      ...base,
      operation: { action: "restore", checkpointId: "../../secret", expectedRevision: "revision" },
    }).success,
  ).toBe(false);
  expect(
    FileCheckpointRequestSchema.safeParse({
      ...base,
      operation: { action: "restore", checkpointId, expectedRevision: "revision" },
    }).success,
  ).toBe(true);
});
test("history responses reject oversized content and checkpoint collections", () => {
  const checkpoint = {
    id: checkpointId,
    createdAt: "2026-09-09",
    action: "milestone",
    size: 0,
    validation: "not-run",
  };
  expect(
    FileCheckpointResultSchema.safeParse({
      status: "listed",
      checkpoints: Array(21).fill(checkpoint),
    }).success,
  ).toBe(false);
  expect(
    FileCheckpointResultSchema.safeParse({
      status: "read",
      checkpoint,
      content: "x".repeat(128 * 1024 + 1),
    }).success,
  ).toBe(false);
});
