import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";

/**
 * Whether starting this script should also open its App Preview. Only a script that serves an app
 * (type "service") has a preview; a plain script, or a name the workspace does not list, just runs.
 */
export function startsWithPreview(
  scripts: readonly Pick<WorkspaceScriptPayload, "scriptName" | "type">[],
  scriptName: string,
): boolean {
  return scripts.some((script) => script.scriptName === scriptName && script.type === "service");
}
