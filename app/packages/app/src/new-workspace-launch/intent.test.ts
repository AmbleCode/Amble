import { describe, expect, it } from "vitest";
import {
  allowsChatWithoutProject,
  intentForLaunchTarget,
  launchTargetForIntent,
  resolveNewWorkspaceIntent,
} from "./intent";
import { BLANK_TERMINAL_PROFILE_ID, CHAT_LAUNCH_TARGET, terminalLaunchTarget } from "./target";

describe("intent for a launch target", () => {
  it("maps the persisted chat target to the chat intent", () => {
    expect(intentForLaunchTarget(CHAT_LAUNCH_TARGET)).toBe("chat");
  });

  it("maps any terminal target, including a removed profile, to the terminal intent", () => {
    expect(intentForLaunchTarget(terminalLaunchTarget(BLANK_TERMINAL_PROFILE_ID))).toBe("terminal");
    expect(intentForLaunchTarget(terminalLaunchTarget("missing-profile"))).toBe("terminal");
  });
});

describe("resolving the selected intent", () => {
  it("pins Build regardless of the resolved target", () => {
    expect(
      resolveNewWorkspaceIntent({ isBuildIntent: true, launchTarget: CHAT_LAUNCH_TARGET }),
    ).toBe("build");
    expect(
      resolveNewWorkspaceIntent({
        isBuildIntent: true,
        launchTarget: terminalLaunchTarget("codex"),
      }),
    ).toBe("build");
  });

  it("derives Chat and Terminal from the launch target", () => {
    expect(
      resolveNewWorkspaceIntent({ isBuildIntent: false, launchTarget: CHAT_LAUNCH_TARGET }),
    ).toBe("chat");
    expect(
      resolveNewWorkspaceIntent({
        isBuildIntent: false,
        launchTarget: terminalLaunchTarget("codex"),
      }),
    ).toBe("terminal");
  });
});

describe("chat without a project", () => {
  it("stays available for chat on a capable host", () => {
    expect(allowsChatWithoutProject({ supportsChatWorkspaces: true, intent: "chat" })).toBe(true);
  });

  it("is withdrawn for build and terminal, and on hosts without chat workspaces", () => {
    expect(allowsChatWithoutProject({ supportsChatWorkspaces: true, intent: "build" })).toBe(false);
    expect(allowsChatWithoutProject({ supportsChatWorkspaces: true, intent: "terminal" })).toBe(
      false,
    );
    expect(allowsChatWithoutProject({ supportsChatWorkspaces: false, intent: "chat" })).toBe(false);
  });
});

describe("launch target for an intent", () => {
  it("switches Chat to the chat target", () => {
    expect(launchTargetForIntent("chat", terminalLaunchTarget("claude"))).toEqual(
      CHAT_LAUNCH_TARGET,
    );
  });

  it("starts Terminal on the default shell when the current target is chat", () => {
    expect(launchTargetForIntent("terminal", CHAT_LAUNCH_TARGET)).toEqual(
      terminalLaunchTarget(BLANK_TERMINAL_PROFILE_ID),
    );
  });

  it("keeps the selected terminal profile when Terminal is reselected", () => {
    const profileTarget = terminalLaunchTarget("codex");
    expect(launchTargetForIntent("terminal", profileTarget)).toBe(profileTarget);
  });

  it("keeps the current target for Build, which is an action rather than a target", () => {
    const profileTarget = terminalLaunchTarget("codex");
    expect(launchTargetForIntent("build", profileTarget)).toBe(profileTarget);
    expect(launchTargetForIntent("build", CHAT_LAUNCH_TARGET)).toBe(CHAT_LAUNCH_TARGET);
  });
});
