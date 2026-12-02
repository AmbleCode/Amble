import { describe, expect, test } from "vitest";
import { OWNER_PERMISSIONS, SessionAuthorization } from "./index.js";

/**
 * Check-ins (Stage 5) are schedules on the existing schedule RPCs. The host is the Owner gate:
 * every schedule request and its answer needs automation.manage, and a Viewer session never
 * reaches the scheduler, whatever the app shows.
 */
const REQUESTS = [
  "schedule/create",
  "schedule/list",
  "schedule/logs",
  "schedule/pause",
  "schedule/resume",
  "schedule/delete",
  "schedule/run-once",
] as const;

describe("check-in schedule operations", () => {
  const owner = new SessionAuthorization(OWNER_PERMISSIONS);
  const viewer = new SessionAuthorization(["desktop.use"], true);
  const withoutAutomation = new SessionAuthorization(
    OWNER_PERMISSIONS.filter((permission) => permission !== "automation.manage"),
  );

  test.each(REQUESTS)("%s is allowed for the Owner in both directions", (type) => {
    expect(owner.allowsInbound({ type })).toBe(true);
    expect(owner.allowsOutbound({ type: `${type}/response` } as never)).toBe(true);
  });
  test.each(REQUESTS)("%s is denied to a Viewer session in both directions", (type) => {
    expect(viewer.allowsInbound({ type })).toBe(false);
    expect(viewer.allowsOutbound({ type: `${type}/response` } as never)).toBe(false);
  });
  test.each(REQUESTS)("%s is denied without automation.manage", (type) => {
    expect(withoutAutomation.allowsInbound({ type })).toBe(false);
    expect(withoutAutomation.allowsOutbound({ type: `${type}/response` } as never)).toBe(false);
  });
});
