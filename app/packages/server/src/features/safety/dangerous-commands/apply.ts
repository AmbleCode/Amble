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
    if (verdict) Object.assign(request, annotateRequest(request, verdict));
  } catch {
    // A classifier fault must not drop or hide a permission request.
  }
}
