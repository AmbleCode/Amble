import { describe, expect, it } from "vitest";

import {
  MISSING_AGENT_RECORD_GRACE_MS,
  resolveWorkspaceAgentTabPresentation,
} from "@/panels/agent-tab-presentation";

function placement(
  overrides: {
    projectName?: string;
    workspaceName?: string | null;
    currentBranch?: string | null;
  } = {},
) {
  const { projectName = "my-project", currentBranch = "main" } = overrides;
  const workspaceName = "workspaceName" in overrides ? overrides.workspaceName : "my-workspace";
  return {
    projectKey: "project-key",
    projectName,
    workspaceName,
    checkout: {
      cwd: "/repo",
      isGit: true as const,
      currentBranch,
      remoteUrl: null,
      worktreeRoot: "/repo",
      isPaseoOwnedWorktree: false as const,
      mainRepoRoot: null,
    },
  };
}

describe("resolveWorkspaceAgentTabPresentation", () => {
  it("renders a successful title instead of the loading state", () => {
    const presentation = resolveWorkspaceAgentTabPresentation({
      title: "Fix login retries",
      provider: "codex",
      projectPlacement: placement(),
      cwd: "/repo",
      hasAgent: true,
    });

    expect(presentation.label).toBe("Fix login retries");
    expect(presentation.titleState).toBe("ready");
    expect(presentation.tooltip).toBe("Fix login retries");
  });

  it("falls back to the workspace name when the title is missing", () => {
    const presentation = resolveWorkspaceAgentTabPresentation({
      title: null,
      provider: "codex",
      projectPlacement: placement(),
      cwd: "/repo",
      hasAgent: true,
    });

    expect(presentation.label).toBe("my-workspace");
    expect(presentation.titleState).toBe("ready");
    expect(presentation.label).not.toBe("Loading...");
  });

  it("treats the placeholder title as missing and falls back to project/branch", () => {
    const presentation = resolveWorkspaceAgentTabPresentation({
      title: "New agent",
      provider: "codex",
      projectPlacement: placement({ workspaceName: null, currentBranch: "feature/auth" }),
      cwd: "/repo",
      hasAgent: true,
    });

    expect(presentation.label).toBe("my-project");
    expect(presentation.titleState).toBe("ready");
  });

  it("falls back to the git branch and then the cwd basename", () => {
    const branchOnly = resolveWorkspaceAgentTabPresentation({
      title: "   ",
      provider: "codex",
      projectPlacement: placement({
        projectName: "   ",
        workspaceName: null,
        currentBranch: "feature/auth",
      }),
      cwd: "/repo",
      hasAgent: true,
    });
    expect(branchOnly.label).toBe("feature/auth");

    const cwdOnly = resolveWorkspaceAgentTabPresentation({
      title: null,
      provider: "codex",
      projectPlacement: null,
      cwd: "/Users/user/Documents/GitHub/AmbleCode",
      hasAgent: true,
    });
    expect(cwdOnly.label).toBe("AmbleCode");
    expect(cwdOnly.titleState).toBe("ready");
  });

  it("keeps a meaningful provider subtitle instead of a bare id", () => {
    const presentation = resolveWorkspaceAgentTabPresentation({
      title: null,
      provider: "codex",
      projectPlacement: placement(),
      cwd: "/repo",
      hasAgent: true,
    });

    expect(presentation.subtitle).toContain("Codex agent");
    expect(presentation.subtitle).not.toMatch(/^[0-9a-f]{7}$/);
  });

  it("stays loading during the phantom grace window", () => {
    const atSeen = resolveWorkspaceAgentTabPresentation({
      title: null,
      provider: "codex",
      projectPlacement: null,
      cwd: null,
      hasAgent: false,
      missingElapsedMs: 0,
    });
    const justBeforeBound = resolveWorkspaceAgentTabPresentation({
      title: null,
      provider: "codex",
      projectPlacement: null,
      cwd: null,
      hasAgent: false,
      missingElapsedMs: MISSING_AGENT_RECORD_GRACE_MS - 1,
    });

    expect(atSeen.titleState).toBe("loading");
    expect(atSeen.label).toBe("");
    expect(justBeforeBound.titleState).toBe("loading");
    expect(justBeforeBound.label).toBe("");
  });

  it("shows a provider fallback once the phantom grace bound passes instead of Loading...", () => {
    const presentation = resolveWorkspaceAgentTabPresentation({
      title: null,
      provider: "opencode",
      projectPlacement: null,
      cwd: null,
      hasAgent: false,
      missingElapsedMs: MISSING_AGENT_RECORD_GRACE_MS,
    });

    expect(presentation.titleState).toBe("ready");
    expect(presentation.label).toBe("Opencode");
    expect(presentation.label).not.toBe("Loading...");
    expect(presentation.tooltip).toBe("Opencode");
    expect(presentation.subtitle).toBe("Agent not found · retrying on open");
    expect(presentation.label).not.toMatch(/^[0-9a-f]{7}$/);
  });

  it("shows a generic fallback when the phantom has no provider", () => {
    const presentation = resolveWorkspaceAgentTabPresentation({
      title: null,
      projectPlacement: null,
      cwd: null,
      hasAgent: false,
      missingElapsedMs: MISSING_AGENT_RECORD_GRACE_MS,
    });

    expect(presentation.label).toBe("New agent");
    expect(presentation.titleState).toBe("ready");
    expect(presentation.subtitle).toBe("Agent not found · retrying on open");
  });

  it("lets a record appearing during the grace window win with the real title", () => {
    const presentation = resolveWorkspaceAgentTabPresentation({
      title: "Fix login retries",
      provider: "codex",
      projectPlacement: null,
      cwd: null,
      hasAgent: true,
      missingElapsedMs: MISSING_AGENT_RECORD_GRACE_MS - 1,
    });

    expect(presentation.titleState).toBe("ready");
    expect(presentation.label).toBe("Fix login retries");
    expect(presentation.subtitle).toBe("Codex agent");
    expect(presentation.label).not.toBe("Loading...");
  });
});
