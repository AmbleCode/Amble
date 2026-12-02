import type {
  AgentPermissionRequest,
  AgentPermissionResponse,
} from "../../../server/agent/agent-sdk-types.js";
import type { ApprovalPromptStatus, ApprovalScope } from "./types.js";

const SESSION_DESTINATIONS = new Set(["session"]);
const REMEMBERED_DESTINATIONS = new Set(["localSettings", "projectSettings", "userSettings"]);

function destinationOf(update: unknown): string | undefined {
  const value = (update as { destination?: unknown } | null)?.destination;
  return typeof value === "string" ? value : undefined;
}

/**
 * Which approval scopes the provider itself offered for this request. A provider that suggests no
 * permission updates (or names no destination) supports only "once": nothing is invented.
 */
export function approvalScopesFor(
  request: Pick<AgentPermissionRequest, "suggestions">,
): ApprovalScope[] {
  const scopes: ApprovalScope[] = ["once"];
  const destinations = (request.suggestions ?? []).map(destinationOf);
  if (destinations.some((entry) => entry && SESSION_DESTINATIONS.has(entry)))
    scopes.push("session");
  if (destinations.some((entry) => entry && REMEMBERED_DESTINATIONS.has(entry)))
    scopes.push("always");
  return scopes;
}

/** The provider response for an answered card. Only the provider's own suggestions are applied. */
export function permissionResponseFor(
  status: Extract<
    ApprovalPromptStatus,
    "approved" | "approved_session" | "approved_always" | "denied"
  >,
  request: Pick<AgentPermissionRequest, "suggestions">,
): AgentPermissionResponse {
  if (status === "denied") return { behavior: "deny", message: "Declined in chat." };
  if (status === "approved") return { behavior: "allow" };
  const wanted = status === "approved_session" ? SESSION_DESTINATIONS : REMEMBERED_DESTINATIONS;
  const updatedPermissions = (request.suggestions ?? []).filter((update) => {
    const destination = destinationOf(update);
    return destination !== undefined && wanted.has(destination);
  });
  return updatedPermissions.length
    ? { behavior: "allow", updatedPermissions }
    : { behavior: "allow" };
}

export function isAnsweredApproval(
  status: ApprovalPromptStatus,
): status is "approved" | "approved_session" | "approved_always" | "denied" {
  return (
    status === "approved" ||
    status === "approved_session" ||
    status === "approved_always" ||
    status === "denied"
  );
}

const NOTICE: Record<ApprovalScope, string> = {
  once: "Approved.",
  session: "Approved for this session.",
  always: "Approved, and remembered.",
};
/** The short answer shown after a card button: a denial when no scope was chosen. */
export function approvalNotice(scope: ApprovalScope | undefined): string {
  return scope ? NOTICE[scope] : "Denied.";
}

const STATUS: Record<ApprovalScope, "approved" | "approved_session" | "approved_always"> = {
  once: "approved",
  session: "approved_session",
  always: "approved_always",
};
export const approvedStatusFor = (scope: ApprovalScope) => STATUS[scope];

/** Picks the scope for a card action id; undefined means the action is not an approval. */
export function scopeForAction(
  actionId: string,
  ids: { once: string; session: string; always: string },
): ApprovalScope | undefined {
  if (actionId === ids.once) return "once";
  if (actionId === ids.session) return "session";
  if (actionId === ids.always) return "always";
  return undefined;
}

/**
 * The one line a settled card is rewritten to (its buttons or code box removed), so the thread keeps
 * a record of what happened instead of a silent gap. It never names a code or a token.
 */
export function settledCardText(kind: "code" | "approval", status: string): string {
  if (kind === "code") {
    if (status === "submitted") return "One-time code received.";
    if (status === "expired") return "One-time code request expired.";
    if (status === "cancelled") return "One-time code request cancelled.";
    return "One-time code request ended.";
  }
  switch (status) {
    case "approved":
      return "Approved.";
    case "approved_session":
      return "Approved for this session.";
    case "approved_always":
      return "Approved, and remembered.";
    case "denied":
      return "Denied.";
    case "expired":
      return "Approval request expired. Nothing was approved.";
    case "unavailable":
      return "Answered elsewhere.";
    default:
      return "Approval request ended. Nothing was approved.";
  }
}
