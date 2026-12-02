import type { JsonValue } from "@getpaseo/protocol/agent-types";
import type { RemoteStudioTarget } from "./remote-studio";

/** Old clients saved a host URL after Start app instead of a private viewer target. */
export function resolveStoredStudioServiceTarget(input: {
  state: JsonValue | undefined;
  serverId: string;
  workspaceId: string;
}): RemoteStudioTarget | null {
  const { state, serverId, workspaceId } = input;
  if (!state || typeof state !== "object" || Array.isArray(state)) return null;
  if (
    state.ambleView !== "studio" ||
    state.awaitingStart === true ||
    state.remoteStudio != null ||
    state.remoteApp != null ||
    typeof state.serviceUrl !== "string" ||
    typeof state.serviceScriptName !== "string" ||
    !state.serviceScriptName.trim() ||
    !serverId.trim() ||
    !workspaceId.trim()
  )
    return null;
  // The URL never grants access or chooses a port. The host admits the exact
  // registered service in this workspace through its existing private viewer.
  return { serverId, workspaceId, scriptName: state.serviceScriptName };
}
