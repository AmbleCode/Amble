import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";

/** Use configured capabilities, never the project name or the presence of Git alone. */
export function workspaceProjectCapabilities(scripts: readonly WorkspaceScriptPayload[]) {
  return {
    hasScripts: scripts.length > 0,
    hasApp: scripts.some((script) => script.type === "service" || script.scriptName === "desktop"),
  };
}
