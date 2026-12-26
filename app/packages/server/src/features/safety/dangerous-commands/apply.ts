import type { AgentPermissionRequest } from "../../../server/agent/agent-sdk-types.js";
import { currentFloorPolicy } from "./current-policy.js";
import { annotateRequest, assessCommand, shellCommandOf } from "./floor.js";

/**
 * Narrow seam for the agent manager: annotates a shell permission request in place when its command
 * is dangerous. Never throws and never changes whether the request is shown.
 */
export function applyDangerousCommandFloor(request: AgentPermissionRequest): void {
  try {
    const command = shellCommandOf(request);
    if (command === null) return;
    const verdict = assessCommand(command, currentFloorPolicy());
    if (!verdict) return;
    const annotated = annotateRequest(request, verdict);
    Object.assign(request, annotated);
    // Object.assign cannot remove a key the floor dropped.
    if (!("suggestions" in annotated)) delete request.suggestions;
  } catch {
    // A classifier fault must not drop or hide a permission request.
  }
}
