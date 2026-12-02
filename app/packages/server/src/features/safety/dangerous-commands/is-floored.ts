import { currentFloorPolicy } from "./current-policy.js";
import { mayAutoApprove } from "./floor.js";

/** True when this Bash call is on the floor and so must reach a person even in a bypass mode. */
export function isFlooredBash(toolName: string, input: Record<string, unknown>): boolean {
  if (toolName !== "Bash" || typeof input.command !== "string") return false;
  try {
    return !mayAutoApprove(input.command, currentFloorPolicy());
  } catch {
    return false;
  }
}
