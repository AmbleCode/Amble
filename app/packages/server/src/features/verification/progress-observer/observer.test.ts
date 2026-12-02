import { describe, expect, it, vi } from "vitest";
import { ProgressObserver, type ProgressObservation } from "./index.js";

function fixture(options = {}) {
  const scope = {
    computerId: "computer",
    projectId: "project",
    workspaceId: "workspace",
    agentId: "agent",
    runId: "run",
  };
  const source = { revision: "source", policyRevision: "policy" };
  let current = true,
    sequence = 0;
  const changed = vi.fn(),
    observer = new ProgressObserver({ current: () => current, changed }, options);
  observer.begin(scope, source);
  const failure = (
    overrides: Partial<Extract<ProgressObservation, { kind: "operation" }>> = {},
  ) => {
    const event: ProgressObservation = {
      eventId: `e${++sequence}`,
      at: `2026-10-24T12:00:${String(sequence).padStart(2, "0")}Z`,
      source,
      kind: "operation",
      operationKey: "command-hash",
      operation: "Run check",
      activity: "build",
      outcome: "failed",
      failureCode: "COMMAND_EXIT_NONZERO",
      resultKey: "same-failure-hash",
      evidenceKey: "evidence-a",
      ...overrides,
    };
    observer.observe(scope, event);
    return event;
  };
  return {
    scope,
    source,
    observer,
    failure,
    changed,
    snapshot: () => observer.snapshot(scope)!,
    revoke: () => {
      current = false;
    },
  };
}
describe("bounded evidence based progress advisories", () => {
  it("detects three actual identical failures and deduplicates continued retries", () => {
    const f = fixture();
    f.failure();
    f.failure();
    expect(f.snapshot().advisories).toHaveLength(0);
    f.failure();
    const id = f.snapshot().advisories[0]?.id;
    f.failure();
    expect(f.snapshot().advisories).toHaveLength(1);
    expect(f.snapshot().advisories[0]).toMatchObject({
      id,
      attempts: 4,
      reason: "repeated-failure",
      advisory: true,
      state: "active",
    });
  });
  it("does not count replayed provider rows twice", () => {
    const f = fixture(),
      event = f.failure();
    for (let i = 0; i < 10; i++) f.observer.observe(f.scope, event);
    expect(f.snapshot().historySize).toBe(1);
    expect(f.snapshot().advisories).toHaveLength(0);
  });
  it("changed failure output and new evidence break retry episodes", () => {
    const f = fixture();
    f.failure();
    f.failure();
    f.failure({ resultKey: "different-output" });
    expect(f.snapshot().advisories).toHaveLength(0);
    f.failure({ resultKey: "different-output" });
    f.failure({ resultKey: "different-output" });
    expect(f.snapshot().advisories).toHaveLength(1);
    f.observer.observe(f.scope, {
      kind: "evidence",
      eventId: "new",
      at: "2026-10-24T12:01:00Z",
      source: f.source,
      evidenceKey: "new-evidence",
    });
    expect(f.snapshot().advisories[0]?.state).toBe("resolved");
    f.failure({ evidenceKey: "new-evidence" });
    expect(f.snapshot().advisories).toHaveLength(1);
  });
  it("retires an active warning when failure output changes without claiming success", () => {
    const f = fixture();
    f.failure();
    f.failure();
    f.failure();
    f.failure({ resultKey: "a different known failure" });
    expect(f.snapshot().advisories[0]?.state).toBe("resolved");
    expect(f.snapshot().ended).toBe(false);
  });
  it("useful read-only work and unknown results do not produce an advisory", () => {
    const f = fixture();
    for (let i = 0; i < 12; i++)
      f.failure({
        activity: "read",
        outcome: "succeeded",
        resultKey: `read-${i}`,
        evidenceKey: `evidence-${i}`,
      });
    for (let i = 0; i < 12; i++)
      f.failure({ outcome: "unknown", failureCode: null, resultKey: null });
    expect(f.snapshot().advisories).toHaveLength(0);
  });
  it("requires explicitly classified reads without evidence, not unchanged files", () => {
    const f = fixture();
    for (let i = 0; i < 3; i++)
      f.failure({ activity: "read", outcome: "no-new-evidence", failureCode: null });
    expect(f.snapshot().advisories[0]?.reason).toBe("repeated-read-without-evidence");
  });
  it.each(["permission", "long-running-tool", "intentional-polling"] as const)(
    "does not warn during %s waits",
    (reason) => {
      const f = fixture();
      f.failure();
      f.failure();
      f.observer.observe(f.scope, {
        kind: "wait",
        eventId: "wait",
        at: "2026-10-24T12:01:00Z",
        source: f.source,
        reason,
      });
      for (let i = 0; i < 5; i++) f.failure();
      expect(f.snapshot().advisories).toHaveLength(0);
      expect(f.snapshot().waiting).toBe(reason);
    },
  );
  it("intentional polling failures do not establish ineffective retries", () => {
    const f = fixture();
    for (let i = 0; i < 5; i++) f.failure({ activity: "poll" });
    expect(f.snapshot().advisories).toHaveLength(0);
  });
  it("source updates retire old advisories and reject late old-source events", () => {
    const f = fixture();
    f.failure();
    f.failure();
    f.failure();
    f.observer.updateSource(f.scope, { ...f.source, revision: "new" });
    f.failure();
    expect(f.snapshot().historySize).toBe(0);
    expect(f.snapshot().advisories[0]?.state).toBe("stale");
  });
  it("unknown source cannot support a current progress claim", () => {
    const f = fixture();
    const source = { revision: null, policyRevision: null };
    f.observer.updateSource(f.scope, source);
    for (let i = 0; i < 5; i++) f.failure({ source });
    expect(f.snapshot().coverage).toBe("unknown");
    expect(f.snapshot().advisories).toHaveLength(0);
  });
  it.each(["settled", "canceled"] as const)(
    "fences late results after native %s without canceling work",
    (state) => {
      const f = fixture();
      f.failure();
      f.failure();
      f.observer.observe(f.scope, {
        kind: "lifecycle",
        eventId: "end",
        at: "2026-10-24T12:01:00Z",
        source: f.source,
        state,
      });
      f.failure();
      expect(f.snapshot().ended).toBe(true);
      expect(f.snapshot().advisories).toHaveLength(0);
    },
  );
  it("keeps history bounded and cannot expose a replaced or revoked run", () => {
    const f = fixture({ historyLimit: 4 });
    for (let i = 0; i < 20; i++) f.failure();
    expect(f.snapshot().historySize).toBe(4);
    expect(f.snapshot().advisories).toHaveLength(1);
    expect(f.observer.snapshot({ ...f.scope, projectId: "other-project" })).toBeNull();
    f.revoke();
    expect(f.observer.snapshot(f.scope)).toBeNull();
    f.observer.dispose();
    expect(f.observer.snapshot(f.scope)).toBeNull();
  });
  it("invalid numeric options cannot disable history bounds", () => {
    const f = fixture({ historyLimit: Number.NaN, threshold: Number.POSITIVE_INFINITY });
    for (let i = 0; i < 80; i++) f.failure();
    expect(f.snapshot().historyLimit).toBe(64);
    expect(f.snapshot().historySize).toBe(64);
  });
});
