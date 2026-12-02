import { describe, expect, it } from "vitest";
import {
  actionableFeedback,
  eligibleRepairAgent,
  feedbackUrl,
  linkVerification,
  proposeFix,
  redactFeedback,
  reopenFeedback,
  repairBlocker,
  repairContextKey,
  repairScopeKey,
  selectFeedback,
} from "./model";
import { assignedItem, repairContext, repairPr, verificationRecord } from "./fixtures";

describe("selected PR feedback", () => {
  it("excludes resolved/outdated/empty comments, approvals and successful checks", () => {
    const pr = repairPr(),
      comment = pr.activity[0]!;
    pr.activity.push(
      { ...comment, id: "resolved", location: { path: "a", isResolved: true } },
      { ...comment, id: "general-resolved", location: undefined, threadIsResolved: true },
      { ...comment, id: "old", location: { path: "a", isOutdated: true } },
      { ...comment, id: "empty", body: " " },
      { ...comment, id: "approved", kind: "review", reviewState: "approved" },
    );
    pr.checks.push({ ...pr.checks[0]!, status: "success" });
    expect(actionableFeedback(pr).map((item) => item.id)).toEqual([
      "comment:comment-1",
      'check:["CI","Tests"]',
    ]);
  });
  it("deduplicates comments and logical checks, including reruns", () => {
    const pr = repairPr();
    pr.activity.push(pr.activity[0]!);
    pr.checks.push({ ...pr.checks[0]!, detailRef: { checkRunId: 999 } });
    expect(actionableFeedback(pr)).toHaveLength(2);
  });
  it("selects only current open items and does not resend assigned or verified feedback", () => {
    const items = actionableFeedback(repairPr()),
      row = assignedItem();
    const records = { [row.feedback.id]: row };
    expect(
      selectFeedback(items, records, [items[0]!.id, items[1]!.id, "missing"]).map(
        (item) => item.id,
      ),
    ).toEqual([items[1]!.id]);
    expect(
      selectFeedback(items, { [row.feedback.id]: { ...row, status: "verified" } }, [items[0]!.id]),
    ).toEqual([]);
  });
  it("bounds feedback and selected items", () => {
    const pr = repairPr();
    pr.activity = Array.from({ length: 150 }, (_, i) => ({ ...pr.activity[0]!, id: `c${i}` }));
    const items = actionableFeedback(pr);
    expect(items).toHaveLength(100);
    expect(
      selectFeedback(
        items,
        {},
        items.map((item) => item.id),
      ),
    ).toHaveLength(20);
  });
});

describe("authority and scope", () => {
  it.each([
    [{ authorized: false }, "denied"],
    [{ connected: false }, "offline"],
    [{ active: false }, "loading"],
    [{ sourceDenied: true }, "denied"],
    [{ ready: false }, "loading"],
    [{ failed: true }, "failedLoad"],
    [{ safeSend: false }, "updateHost"],
    [{ branch: "main" }, "branchMismatch"],
    [{ revision: null }, "branchMismatch"],
  ] as const)("blocks %j", (change, expected) => {
    expect(repairBlocker({ ...repairContext(), ...change })).toBe(expected);
  });
  it("binds host, workspace, cwd, PR, revision and current connection authority", () => {
    const context = repairContext();
    for (const field of ["serverId", "workspaceId", "cwd", "prUrl"] as const)
      expect(repairScopeKey({ ...context.scope, [field]: "other" })).not.toBe(
        repairScopeKey(context.scope),
      );
    expect(repairContextKey({ ...context, authorityKey: "new connection" })).not.toBe(
      repairContextKey(context),
    );
    expect(repairContextKey({ ...context, stateToken: "edited" })).not.toBe(
      repairContextKey(context),
    );
  });
  it("requires the exact idle workspace agent, not just the same repository", () => {
    const scope = repairContext().scope,
      agent = { id: "a", title: null, cwd: scope.cwd, workspaceId: scope.workspaceId, busy: false };
    expect(eligibleRepairAgent(agent, scope)).toBe(true);
    for (const change of [
      { cwd: "/repo/other" },
      { workspaceId: "other" },
      { workspaceId: undefined },
      { busy: true },
      { archivedAt: new Date() },
    ])
      expect(eligibleRepairAgent({ ...agent, ...change }, scope)).toBe(false);
  });
});

describe("repair evidence", () => {
  it("requires explicit proposal; confirmed submission alone never verifies a fix", () => {
    const assigned = assignedItem(),
      record = verificationRecord();
    expect(linkVerification(assigned, record, repairContext().revision!)).toBe(assigned);
    const proposed = proposeFix(assigned, "2026-10-23T10:02:00Z");
    expect(proposed.status).toBe("fixProposed");
    expect(linkVerification(proposed, record, repairContext().revision!).status).toBe("verified");
    expect(
      linkVerification(proposed, record, repairContext().revision!).attempts[0]?.verification
        ?.runId,
    ).toBe(record.run.runId);
  });
  it("never treats uncertain delivery as a proposed fix", () => {
    const row = assignedItem();
    row.attempts[0]!.delivery = "unknown";
    expect(proposeFix(row, "2026-10-23T10:02:00Z")).toBe(row);
  });
  it.each(["running", "cancelled", "unknown"] as const)("does not certify a %s run", (status) => {
    const row = proposeFix(assignedItem(), "2026-10-23T10:02:00Z"),
      record = verificationRecord();
    record.result!.status = status;
    expect(linkVerification(row, record, repairContext().revision!)).toBe(row);
  });
  it("rejects old runs, unknown/stale content, later edits, missing observation and another revision", () => {
    const row = proposeFix(assignedItem(), "2026-10-23T10:02:00Z");
    const unknown = verificationRecord();
    unknown.current = null;
    const old = verificationRecord();
    old.result!.startedAt = "2026-10-22T08:00:00Z";
    const edited = verificationRecord();
    edited.changed = true;
    const unavailable = verificationRecord();
    unavailable.observationUnavailable = true;
    const stale = verificationRecord();
    stale.current = { revision: "1".repeat(40), content: "c".repeat(64) };
    for (const record of [unknown, old, edited, unavailable, stale, undefined])
      expect(linkVerification(row, record, repairContext().revision!)).toBe(row);
    expect(linkVerification(row, verificationRecord(), "f".repeat(40))).toBe(row);
  });
  it("links failed evidence and deliberately reopens while preserving the assignment history", () => {
    const row = proposeFix(assignedItem(), "2026-10-23T10:02:00Z"),
      record = verificationRecord();
    record.result!.status = "failed";
    record.result!.exitCode = 1;
    const failed = linkVerification(row, record, repairContext().revision!);
    expect(failed.status).toBe("failed");
    expect(reopenFeedback(failed)).toEqual({ ...failed, status: "open" });
    expect(reopenFeedback(row)).toBe(row);
  });
});

it("redacts token-shaped source text and strips URL credentials/queries", () => {
  const token = "ghp_syntheticSecret1234";
  expect(
    redactFeedback(
      `hello ${token} Bearer secret123 token=another https://github.com/a/b?token=secret`,
    ),
  ).not.toMatch(/syntheticSecret|secret123|another/);
  expect(feedbackUrl("https://user:secret@github.com/a/b")).toBeNull();
  expect(feedbackUrl("javascript:alert(1)")).toBeNull();
  expect(feedbackUrl("https://github.com/a/b?token=secret#discussion_r42")).toBe(
    "https://github.com/a/b#discussion_r42",
  );
  expect(redactFeedback("a".repeat(6000))).toHaveLength(4000);
});
