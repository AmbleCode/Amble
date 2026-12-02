import { expect, test } from "vitest";
import {
  BackgroundProcessesSnapshotSchema,
  BackgroundProcessStopRequestSchema,
} from "./background-processes.js";
test("bounded opaque stop requires exact observation revision", () => {
  const request = {
    type: "agent.background_process.stop.request",
    agentId: "agent",
    requestId: "r",
    id: "opaque",
    revision: "observation",
  };
  expect(BackgroundProcessStopRequestSchema.safeParse(request).success).toBe(true);
  expect(BackgroundProcessStopRequestSchema.safeParse({ ...request, revision: "" }).success).toBe(
    false,
  );
  expect(
    BackgroundProcessStopRequestSchema.safeParse({ ...request, id: "x".repeat(201) }).success,
  ).toBe(false);
  expect(
    BackgroundProcessesSnapshotSchema.safeParse({ state: "unknown", revision: "r", items: [] })
      .success,
  ).toBe(false);
});
