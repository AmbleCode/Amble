import { describe, expect, it, vi } from "vitest";
import {
  createRunEvidenceService,
  type RunEvidencePorts,
  type RunFacts,
  type RunCheckFacts,
  type RunReviewFacts,
} from "./index.js";

function fixture() {
  const scope = {
    computerId: "computer",
    projectId: "project",
    workspaceId: "workspace",
    agentId: "agent",
    runId: "run",
  };
  const source = { revision: "source-a", policyRevision: "policy-a" };
  const producer = {
    agentId: "agent",
    provider: "codex",
    model: "configured-model",
    sessionId: "native-thread",
  };
  const run: RunFacts = {
    scope,
    source,
    requestId: "request",
    request: "Fix the selected project",
    producer,
    contextPlanId: "context-plan",
    startedAt: "2026-10-24T12:00:00Z",
    endedAt: "2026-10-24T12:01:00Z",
    settlement: "settled",
    goal: { id: "goal", authority: "native", status: "active" },
    blockers: [],
  };
  const check: RunCheckFacts = {
    scope,
    source,
    receiptId: "check",
    producer,
    kind: "test",
    label: "Affected tests",
    status: "passed",
    structured: true,
    observedAt: "2026-10-24T12:01:00Z",
    freshness: "current",
  };
  const review: RunReviewFacts = {
    scope,
    source,
    receiptId: "review",
    reviewer: { ...producer, agentId: "reviewer", sessionId: "review-thread" },
    outcome: "no-findings",
    independence: "qualified",
    observedAt: "2026-10-24T12:02:00Z",
    freshness: "current",
  };
  let current = true;
  const ports: RunEvidencePorts = {
    authorize: vi.fn(async () => true),
    current: () => current,
    source: vi.fn(async () => ({ ...source })),
    run: vi.fn(async () => structuredClone(run)),
    checks: vi.fn(async () => [structuredClone(check)]),
    reviews: vi.fn(async () => [structuredClone(review)]),
    usage: vi.fn(async () => ({
      scope,
      source,
      accounting: "native_unknown",
      reportedCostUsd: null,
      inputTokens: null,
      outputTokens: null,
      missingCoverage: true,
      observedAt: null,
    })),
  };
  return {
    scope,
    source,
    producer,
    run,
    check,
    review,
    ports,
    revoke: () => {
      current = false;
    },
    service: createRunEvidenceService(ports),
  };
}
describe("evidence linked to native run and existing receipts", () => {
  it("keeps settlement, goal status, test assertions, review and usage coverage separate", async () => {
    const f = fixture(),
      record = await f.service.load(f.scope);
    expect(record.run).toMatchObject({
      settlement: "settled",
      goal: { status: "active", authority: "native" },
      contextPlanId: "context-plan",
    });
    expect(record.checks[0]).toMatchObject({ status: "passed", structured: true });
    expect(record.reviews[0]).toMatchObject({ independence: "qualified", outcome: "no-findings" });
    expect(record.coverage).toEqual({
      run: "current",
      checks: "current",
      review: "current",
      usage: "unknown",
    });
    expect(record.usage?.reportedCostUsd).toBeNull();
    await f.service.assertResponseCurrent(record);
  });
  it("labels test exit-zero without assertions as process completion", async () => {
    const f = fixture();
    f.check.structured = false;
    const record = await f.service.load(f.scope);
    expect(record.checks[0]?.status).toBe("completed");
    expect(f.check.status).toBe("passed");
  });
  it("does not qualify a producer's own review as independent", async () => {
    const f = fixture();
    f.review.reviewer.agentId = f.producer.agentId;
    expect((await f.service.load(f.scope)).reviews[0]?.independence).toBe("not-independent");
  });
  it("retains native session identity when qualifying review independence", async () => {
    const f = fixture();
    f.review.reviewer.sessionId = f.producer.sessionId;
    expect((await f.service.load(f.scope)).reviews[0]?.independence).toBe("not-independent");
  });
  it("invalidates affected source and policy evidence", async () => {
    const f = fixture();
    f.ports.source = async () => ({ revision: "new-source", policyRevision: "new-policy" });
    const record = await f.service.load(f.scope);
    expect(record.coverage).toMatchObject({
      run: "stale",
      checks: "stale",
      review: "stale",
      usage: "stale",
    });
    expect(record.blockers.map((item) => item.code)).toContain("RUN_EVIDENCE_CHECKS_STALE");
  });
  it("preserves unknown source and unavailable owners without exposing errors", async () => {
    const f = fixture();
    f.ports.source = async () => ({ revision: null, policyRevision: null });
    f.ports.checks = async () => {
      throw new Error("secret path and credentials");
    };
    f.ports.reviews = async () => [];
    const record = await f.service.load(f.scope);
    expect(record.coverage).toMatchObject({ run: "unknown", checks: "unknown", review: "missing" });
    expect(JSON.stringify(record)).not.toContain("secret path");
  });
  it("retains exact failed-check/review blockers and does not fabricate numeric usage", async () => {
    const f = fixture();
    f.check.status = "failed";
    f.review.outcome = "findings";
    f.ports.usage = async () => ({
      scope: f.scope,
      source: f.source,
      accounting: "provider_reported",
      reportedCostUsd: Number.NaN,
      inputTokens: -1,
      outputTokens: null,
      missingCoverage: false,
      observedAt: null,
    });
    const record = await f.service.load(f.scope);
    expect(record.blockers.map((item) => item.code)).toEqual(
      expect.arrayContaining(["RUN_EVIDENCE_CHECK_FAILED", "RUN_EVIDENCE_REVIEW_FINDINGS"]),
    );
    expect(record.usage).toMatchObject({
      reportedCostUsd: null,
      inputTokens: null,
      missingCoverage: true,
    });
    expect(record.coverage.usage).toBe("unknown");
  });
  it("does not synthesize native history after restart", async () => {
    const f = fixture();
    f.ports.run = async () => null;
    f.ports.checks = async () => [];
    f.ports.reviews = async () => [];
    f.ports.usage = async () => null;
    expect((await f.service.load(f.scope)).coverage).toEqual({
      run: "missing",
      checks: "missing",
      review: "missing",
      usage: "missing",
    });
  });
});
describe("run evidence authorization and outgoing fences", () => {
  it("denies before any native/source lookup", async () => {
    const f = fixture();
    f.ports.authorize = async () => false;
    await expect(f.service.load(f.scope)).rejects.toThrow("RUN_EVIDENCE_DENIED");
    expect(f.ports.source).not.toHaveBeenCalled();
    expect(f.ports.run).not.toHaveBeenCalled();
  });
  it("rejects revoked asynchronous reads and all metadata", async () => {
    const f = fixture();
    f.ports.run = async () => {
      f.revoke();
      return f.run;
    };
    await expect(f.service.load(f.scope)).rejects.toThrow("RUN_EVIDENCE_ACCESS_CHANGED");
  });
  it("rejects a late receipt from another run or project", async () => {
    const f = fixture();
    f.check.scope = { ...f.scope, runId: "other-run", projectId: "other-project" };
    await expect(f.service.load(f.scope)).rejects.toThrow("RUN_EVIDENCE_SCOPE_CHANGED");
  });
  it("rejects source changes during read and before outgoing delivery", async () => {
    const f = fixture();
    let changed = false;
    f.ports.source = async () => ({
      ...f.source,
      revision: changed ? "changed" : f.source.revision,
    });
    const record = await f.service.load(f.scope);
    changed = true;
    await expect(f.service.assertResponseCurrent(record)).rejects.toThrow(
      "RUN_EVIDENCE_SOURCE_CHANGED",
    );
    changed = false;
    f.ports.run = async () => {
      changed = true;
      return f.run;
    };
    await expect(f.service.load(f.scope)).rejects.toThrow("RUN_EVIDENCE_SOURCE_CHANGED");
  });
  it("rejects cloned proofs, revoked deliveries and disposed services", async () => {
    const f = fixture(),
      record = await f.service.load(f.scope);
    await expect(f.service.assertResponseCurrent(structuredClone(record))).rejects.toThrow(
      "RUN_EVIDENCE_UNBOUND_RESULT",
    );
    f.revoke();
    await expect(f.service.assertResponseCurrent(record)).rejects.toThrow(
      "RUN_EVIDENCE_ACCESS_CHANGED",
    );
    f.service.dispose();
    await expect(f.service.load(f.scope)).rejects.toThrow("RUN_EVIDENCE_ACCESS_CHANGED");
  });
  it("returns bounded diagnostic codes for unavailable source and authorization owners", async () => {
    const f = fixture();
    f.ports.source = async () => {
      throw new Error("secret source path");
    };
    await expect(f.service.load(f.scope)).rejects.toThrow("RUN_EVIDENCE_SOURCE_UNAVAILABLE");
    f.ports.authorize = async () => {
      throw new Error("secret session details");
    };
    await expect(f.service.load(f.scope)).rejects.toThrow("RUN_EVIDENCE_AUTHORIZATION_UNAVAILABLE");
  });
});
