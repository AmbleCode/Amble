import { currentFloorPolicy } from "./current-policy.js";
import type { AgentPermissionRequest } from "../../../server/agent/agent-sdk-types.js";
import { mayAutoApprove, shellCommandOf } from "./floor.js";

/** True when this Bash call is on the floor and so must reach a person even in a bypass mode. */
export function isFlooredBash(toolName: string, input: Record<string, unknown>): boolean {
  if (toolName !== "Bash" || typeof input.command !== "string") return false;
  try {
    return !mayAutoApprove(input.command, currentFloorPolicy());
  } catch {
    return false;
  }
}

/** The same test for a provider that answers its own permission requests in an auto mode. */
export function isFlooredRequest(request: AgentPermissionRequest): boolean {
  const command = shellCommandOf(request);
  if (command === null) return false;
  try {
    return !mayAutoApprove(command, currentFloorPolicy());
  } catch {
    return false;
  }
}
