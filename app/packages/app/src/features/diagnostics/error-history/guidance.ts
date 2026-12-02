import type { ErrorAction } from "./types";

export type ErrorGuidanceAction = "retry" | "regrant" | "restart";

/**
 * The single guidance action an issue offers. Access regrant outranks restart, which
 * outranks retry, so the most specific existing next step is shown. Copy-only issues
 * return null; guidance is instructions, never a resolution change or a host operation.
 */
export function guidanceActionFor(
  allowedActions: readonly ErrorAction[],
): ErrorGuidanceAction | null {
  if (allowedActions.includes("regrant")) return "regrant";
  if (allowedActions.includes("restart")) return "restart";
  if (allowedActions.includes("retry")) return "retry";
  return null;
}
