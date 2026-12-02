import { describe, expect, it } from "vitest";
import {
  workspaceBoardDefaultColumns,
  type WorkspaceBoardSnapshot,
} from "@getpaseo/protocol/workspace-board";
import {
  activityAccessibleText,
  activityByWorkspace,
  agentText,
  checkPresentation,
  diffAccessibleText,
  formatLineCounts,
  pullRequestAccessibleText,
  pullRequestIconState,
  pullRequestLabel,
} from "./card-activity-view";

const base = (overrides: Partial<WorkspaceBoardSnapshot> = {}): WorkspaceBoardSnapshot => ({
  version: 1,
  projectId: "p",
  revision: "1",
  columns: workspaceBoardDefaultColumns(),
  cards: [],
  updatedAt: "now",
  ...overrides,
});

describe("card activity view", () => {
  it("indexes activity by workspace and tolerates a snapshot without any", () => {
    expect(activityByWorkspace(null).size).toBe(0);
    expect(activityByWorkspace(base()).size).toBe(0);
    const map = activityByWorkspace(
      base({ cardActivity: [{ workspaceId: "a", state: "unavailable" }] }),
    );
    expect(map.get("a")?.state).toBe("unavailable");
  });

  it("describes line counts and files in words for screen readers", () => {
    expect(formatLineCounts({ added: 12, removed: 3 })).toBe("+12 −3");
    expect(diffAccessibleText({ added: 1, removed: 0, files: 1, comparisonBranch: "main" })).toBe(
      "1 line added, 0 lines removed, 1 file changed, compared with main",
    );
  });

  it("keeps PR state colors on the existing badge semantics, with draft as open", () => {
    expect(pullRequestIconState("open")).toBe("open");
    expect(pullRequestIconState("draft")).toBe("open");
    expect(pullRequestIconState("merged")).toBe("merged");
    expect(pullRequestIconState("closed")).toBe("closed");
    expect(pullRequestLabel({ number: 4, state: "open" })).toBe("#4");
    expect(pullRequestLabel({ number: 4, state: "draft" })).toBe("#4 draft");
    expect(pullRequestAccessibleText({ number: 4, state: "merged", checks: "failing" })).toBe(
      "Pull request 4, merged, checks failing",
    );
  });

  it("maps check rollups and hides the badge for none", () => {
    expect(checkPresentation("passing")?.variant).toBe("success");
    expect(checkPresentation("failing")?.variant).toBe("error");
    expect(checkPresentation("pending")?.variant).toBe("warning");
    expect(checkPresentation("none")).toBeNull();
    expect(checkPresentation(undefined)).toBeNull();
  });

  it("announces agent presence and unavailable state", () => {
    expect(agentText({ present: false })).toBe("No agent running");
    expect(agentText({ present: true })).toBe("Agent present");
    expect(agentText({ present: true, status: "running" })).toBe("Agent running");
    expect(activityAccessibleText({ workspaceId: "a", state: "unavailable" })).toBe(
      "Live status unavailable",
    );
    expect(activityAccessibleText({ workspaceId: "a", state: "available" })).toBeNull();
    expect(
      activityAccessibleText({
        workspaceId: "a",
        state: "available",
        diff: { added: 2, removed: 1 },
        agent: { present: true, status: "idle", lastMessage: "Done" },
      }),
    ).toBe("2 lines added, 1 line removed. Agent idle: Done");
  });
});
