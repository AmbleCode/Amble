import type { PrPaneData } from "@/git/pull-request-panel";
import type { TestEvidenceRecord } from "@/features/verification/project-tests";
import type { RepairContext, RepairItem } from "./model";

export function repairContext(): RepairContext {
  return {
    scope: {
      serverId: "host",
      workspaceId: "workspace",
      cwd: "/repo/pr",
      prUrl: "https://github.com/owner/repo/pull/42",
    },
    active: true,
    connected: true,
    authorized: true,
    safeSend: true,
    ready: true,
    failed: false,
    branch: "fix",
    prBranch: "fix",
    revision: "1".repeat(40),
    stateToken: "2".repeat(64),
    authorityKey: "authority-1",
  };
}
export function repairPr(): PrPaneData {
  return {
    provider: { id: "github", label: "GitHub" },
    forge: "github",
    number: 42,
    title: "Fix selection",
    repoOwner: "owner",
    repoName: "repo",
    state: "open",
    headRefName: "fix",
    url: repairContext().scope.prUrl,
    reviewDecision: "changes_requested",
    awaitingReviewers: [],
    activity: [
      {
        id: "comment-1",
        provider: "github",
        kind: "comment",
        author: "reviewer",
        avatarColor: "blue",
        body: "Preserve the selected work when reconnecting.",
        age: "1h ago",
        url: "https://github.com/owner/repo/pull/42#discussion_r1",
        location: { path: "selection.ts", isResolved: false },
      },
    ],
    checks: [
      {
        provider: "github",
        name: "Tests",
        workflow: "CI",
        status: "failure",
        url: "https://github.com/owner/repo/actions/runs/1",
        detailRef: { checkRunId: 1 },
      },
    ],
  };
}
export function assignedItem(): RepairItem {
  return {
    feedback: {
      id: "comment:comment-1",
      kind: "comment",
      label: "reviewer",
      body: "fix",
      url: null,
    },
    status: "assigned",
    attempts: [
      {
        agentId: "agent",
        messageId: "message-1",
        delivery: "confirmed",
        status: "assigned",
        assignedAt: "2026-10-23T09:00:00Z",
        revision: "1".repeat(40),
      },
    ],
  };
}
export function verificationRecord(): TestEvidenceRecord {
  const identity = { revision: "1".repeat(40), content: "a".repeat(64) };
  return {
    run: {
      runId: "b".repeat(32),
      terminalId: "terminal",
      path: `.amble/review-evidence/${"b".repeat(32)}.json`,
    },
    current: identity,
    checkedAt: "2026-10-23T10:03:00Z",
    changed: false,
    observationUnavailable: false,
    result: {
      version: 1,
      runId: "b".repeat(32),
      reporter: "vitest-json",
      startedAt: "2026-10-23T10:00:00Z",
      finishedAt: "2026-10-23T10:01:00Z",
      status: "passed",
      exitCode: 0,
      counts: { passed: 1, failed: 0, skipped: 0, total: 1 },
      failures: [],
      before: identity,
      after: identity,
    },
  };
}
