import { describe, expect, it } from "vitest";
import { reviewEntryState, type ReviewEntryInput } from "./entry-state";

const ready: ReviewEntryInput = {
  agent: {
    status: "idle",
    archivedAt: null,
    lastUserMessageAt: new Date(1),
    pendingPermissions: [],
  },
  canReview: true,
  matchesScope: true,
  turnActive: false,
  connected: true,
  synchronized: true,
};

describe("contextual review entry", () => {
  it("remains available after attention is acknowledged and does not certify success", () => {
    expect(reviewEntryState(ready)).toBe("ready");
    expect(reviewEntryState({ ...ready, agent: { ...ready.agent!, status: "error" } })).toBe(
      "ready",
    );
    expect(reviewEntryState({ ...ready, agent: { ...ready.agent!, status: "closed" } })).toBe(
      "ready",
    );
  });

  it("distinguishes disconnected history from a connected timeline still catching up", () => {
    expect(reviewEntryState({ ...ready, connected: false })).toBe("offline");
    expect(reviewEntryState({ ...ready, synchronized: false })).toBe("updating");
  });

  it("does not offer a result for unsubmitted, active, archived or missing work", () => {
    expect(reviewEntryState({ ...ready, agent: null })).toBe("hidden");
    expect(
      reviewEntryState({ ...ready, agent: { ...ready.agent!, lastUserMessageAt: null } }),
    ).toBe("hidden");
    expect(reviewEntryState({ ...ready, turnActive: true })).toBe("hidden");
    expect(reviewEntryState({ ...ready, agent: { ...ready.agent!, status: "running" } })).toBe(
      "hidden",
    );
    expect(
      reviewEntryState({ ...ready, agent: { ...ready.agent!, archivedAt: new Date(2) } }),
    ).toBe("hidden");
  });

  it("requires the authorized focused conversation, independently of cached state", () => {
    expect(reviewEntryState({ ...ready, canReview: false })).toBe("hidden");
    expect(reviewEntryState({ ...ready, matchesScope: false })).toBe("hidden");
  });
});
