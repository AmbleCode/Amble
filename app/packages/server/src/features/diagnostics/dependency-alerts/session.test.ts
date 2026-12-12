import { expect, it, vi } from "vitest";
import { createDependencyAlertsSession } from "./index.js";
import type {
  DependencyAlertsRequest,
  DependencyAlertsResponse,
} from "@getpaseo/protocol/dependency-alerts";
const request: DependencyAlertsRequest = {
  type: "workspace.dependency_alerts.request",
  requestId: "request",
  workspaceId: "workspace",
  cwd: "/approved",
};
const result = {
  repository: "owner/repo",
  fetchedAt: "2026-10-24T12:00:00Z",
  limited: false,
  alerts: [],
};
it("admits an original-scope response once and denies replay", async () => {
  const emit = vi.fn();
  const feature = createDependencyAlertsSession({
    reader: { read: async () => result },
    authorize: async () => ({ cwd: "/approved", current: () => true, authorize: async () => true }),
    emit,
  });
  await feature.handle(request);
  const response = emit.mock.calls[0]![0] as DependencyAlertsResponse;
  expect(feature.consumeReply(response)).toBe(true);
  expect(feature.consumeReply(response)).toBe(false);
  expect(feature.consumeReply({ ...response })).toBe(false);
});
it("denies before read when host authority refuses", async () => {
  const read = vi.fn();
  const emit = vi.fn();
  const feature = createDependencyAlertsSession({
    reader: { read },
    authorize: async () => null,
    emit,
  });
  await expect(feature.handle(request)).rejects.toThrow("DEPENDENCY_ALERTS_DENIED");
  expect(read).not.toHaveBeenCalled();
  expect(emit).not.toHaveBeenCalled();
});
it("rechecks asynchronous authorization and final synchronous transport identity", async () => {
  let current = true;
  const emit = vi.fn();
  const feature = createDependencyAlertsSession({
    reader: { read: async () => result },
    authorize: async () => ({
      cwd: "/approved",
      current: () => current,
      authorize: async () => true,
    }),
    emit,
  });
  await feature.handle(request);
  current = false;
  expect(feature.consumeReply(emit.mock.calls[0]![0])).toBe(false);
});
it("disposal cancels pending results and denies retained replies", async () => {
  let finish!: (value: typeof result) => void;
  const emit = vi.fn();
  const feature = createDependencyAlertsSession({
    reader: {
      read: () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    },
    authorize: async () => ({ cwd: "/approved", current: () => true, authorize: async () => true }),
    emit,
  });
  const pending = feature.handle(request);
  await vi.waitFor(() => expect(finish).toBeDefined());
  feature.dispose();
  finish(result);
  await expect(pending).rejects.toThrow("DEPENDENCY_ALERTS_DENIED");
  expect(emit).not.toHaveBeenCalled();
});
it("refuses a repeated request and a third concurrent read, then admits reads again", async () => {
  const finishers: ((value: typeof result) => void)[] = [];
  const read = vi.fn(
    () =>
      new Promise<typeof result>((resolve) => {
        finishers.push(resolve);
      }),
  );
  const feature = createDependencyAlertsSession({
    reader: { read },
    authorize: async () => ({ cwd: "/approved", current: () => true, authorize: async () => true }),
    emit: vi.fn(),
  });
  const first = feature.handle(request);
  await expect(feature.handle(request)).rejects.toThrow("DEPENDENCY_ALERTS_BUSY");
  const second = feature.handle({ ...request, requestId: "second" });
  await expect(feature.handle({ ...request, requestId: "third" })).rejects.toThrow(
    "DEPENDENCY_ALERTS_BUSY",
  );
  await vi.waitFor(() => expect(finishers).toHaveLength(2));
  finishers.forEach((finish) => finish(result));
  await Promise.all([first, second]);
  const later = feature.handle({ ...request, requestId: "third" });
  await vi.waitFor(() => expect(finishers).toHaveLength(3));
  finishers[2]!(result);
  await later;
  expect(read).toHaveBeenCalledTimes(3);
});
