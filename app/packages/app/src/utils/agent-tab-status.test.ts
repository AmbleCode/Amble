import { describe, expect, it } from "vitest";
import { resolveAgentTabStatusBucket } from "./agent-tab-status";

describe("resolveAgentTabStatusBucket", () => {
  it("clears a read failure and keeps an unread failure", () => {
    expect(
      resolveAgentTabStatusBucket({
        status: "error",
        isTurnActive: false,
        requiresAttention: false,
      }),
    ).toBe("done");
    expect(
      resolveAgentTabStatusBucket({
        status: "error",
        isTurnActive: false,
        requiresAttention: true,
        attentionReason: "error",
      }),
    ).toBe("failed");
  });

  it("returns null without a status", () => {
    expect(
      resolveAgentTabStatusBucket({
        status: null,
        isTurnActive: false,
        requiresAttention: false,
        attentionReason: null,
      }),
    ).toBeNull();
  });

  it("shows running while a turn is optimistically active", () => {
    expect(
      resolveAgentTabStatusBucket({
        status: "running",
        isTurnActive: true,
        requiresAttention: false,
        attentionReason: null,
      }),
    ).toBe("running");
  });

  it("shows running when the daemon status is running even without an active turn", () => {
    expect(
      resolveAgentTabStatusBucket({
        status: "running",
        isTurnActive: false,
        requiresAttention: false,
        attentionReason: null,
      }),
    ).toBe("running");
  });

  it("does not paint running over a finished attention", () => {
    // The daemon has finalised the run (idle + finished attention) but the client turn liveness or
    // an unacknowledged submission is still optimistic. The tab must show the unread dot, not the
    // running ring.
    expect(
      resolveAgentTabStatusBucket({
        status: "idle",
        isTurnActive: true,
        requiresAttention: true,
        attentionReason: "finished",
      }),
    ).toBe("attention");
  });

  it("does not paint running over an error attention", () => {
    expect(
      resolveAgentTabStatusBucket({
        status: "error",
        isTurnActive: true,
        requiresAttention: true,
        attentionReason: "error",
      }),
    ).toBe("failed");
  });

  it("still shows running when a new turn is running despite unread attention", () => {
    expect(
      resolveAgentTabStatusBucket({
        status: "running",
        isTurnActive: true,
        requiresAttention: true,
        attentionReason: "finished",
      }),
    ).toBe("running");
  });

  it("keeps permission attention as needs_input", () => {
    expect(
      resolveAgentTabStatusBucket({
        status: "running",
        isTurnActive: true,
        requiresAttention: true,
        attentionReason: "permission",
        pendingPermissionCount: 1,
      }),
    ).toBe("needs_input");
  });

  it("reports done for a finished, read agent", () => {
    expect(
      resolveAgentTabStatusBucket({
        status: "idle",
        isTurnActive: false,
        requiresAttention: false,
        attentionReason: null,
      }),
    ).toBe("done");
  });
});
