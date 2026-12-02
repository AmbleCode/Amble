import type { LaunchTarget } from "@/create-agent-preferences/preferences";
import { BLANK_TERMINAL_PROFILE_ID, CHAT_LAUNCH_TARGET, terminalLaunchTarget } from "./target";

/**
 * The three starts the New workspace screen offers. Chat and terminal are launch
 * targets; Build is an action (create-or-reuse the workspace, then open its app
 * preview) that is not persisted, so it keeps whatever target it found.
 */
export type NewWorkspaceIntent = "chat" | "build" | "terminal";

export const NEW_WORKSPACE_INTENTS: readonly NewWorkspaceIntent[] = ["chat", "build", "terminal"];

export function intentForLaunchTarget(target: LaunchTarget): NewWorkspaceIntent {
  return target.kind === "terminal" ? "terminal" : "chat";
}

/**
 * The selected intent: Build pins itself because it is not a launch target,
 * while Chat and Terminal keep deriving from the resolved target so a
 * preference load or a removed profile is still followed.
 */
export function resolveNewWorkspaceIntent(input: {
  isBuildIntent: boolean;
  launchTarget: LaunchTarget;
}): NewWorkspaceIntent {
  return input.isBuildIntent ? "build" : intentForLaunchTarget(input.launchTarget);
}

/**
 * "No workspace — just chat" is chat-only: Build needs a project to preview and
 * a terminal launch is not a chat workspace.
 */
export function allowsChatWithoutProject(input: {
  supportsChatWorkspaces: boolean;
  intent: NewWorkspaceIntent;
}): boolean {
  return input.supportsChatWorkspaces && input.intent === "chat";
}

/**
 * The launch target an intent submits through. Selecting Build changes nothing
 * about the resolved target, so a return to Chat or Terminal keeps the previous
 * choice; Terminal starts on the default shell until a profile is picked.
 */
export function launchTargetForIntent(
  intent: NewWorkspaceIntent,
  current: LaunchTarget,
): LaunchTarget {
  if (intent === "chat") return CHAT_LAUNCH_TARGET;
  if (intent === "terminal") {
    return current.kind === "terminal" ? current : terminalLaunchTarget(BLANK_TERMINAL_PROFILE_ID);
  }
  return current;
}
