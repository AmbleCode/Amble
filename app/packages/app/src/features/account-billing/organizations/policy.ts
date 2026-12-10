/**
 * Which controls to show. The account service makes the real decision on every request;
 * this only keeps the screen from offering what would be refused.
 */
import type { OrganizationCode, OrganizationRole } from "@getpaseo/protocol/account-organizations";

export const ROLE_LABELS: Record<OrganizationRole, string> = {
  owner: "Owner",
  admin: "Admin",
  member: "Member",
};

export function canManagePeople(actor: OrganizationRole): boolean {
  return actor !== "member";
}

/** Roles the actor may give this person; empty means no control. Only owners touch owners. */
export function rolesFor(actor: OrganizationRole, target: OrganizationRole): OrganizationRole[] {
  if (actor === "owner") return ["owner", "admin", "member"];
  if (actor === "admin" && target !== "owner") return ["admin", "member"];
  return [];
}

const MESSAGES: Record<OrganizationCode, string> = {
  ACCOUNT_AUTH_REQUIRED: "Sign in again to manage your team.",
  ORG_INVALID: "Check what you entered and try again.",
  ORG_DENIED: "You no longer have permission to do that.",
  ORG_STALE: "The team changed. Check it and try again.",
  ORG_LIMIT: "You have reached the team limit.",
  ORG_INVITE_INVALID: "That invite code is wrong, used, expired or for a different email.",
  ORG_PLAN_REQUIRED: "There are no seats for this team.",
  ORG_PLAN_IN_USE: "Your plan already covers another team.",
  ORG_SEATS_FULL: "Every seat is taken.",
  ORG_LAST_OWNER: "A team needs an owner. Make someone else an owner first.",
  ORG_ALREADY_MEMBER: "That person is already in the team.",
  ORG_UNAVAILABLE: "The request did not finish. Refresh to see what changed.",
};

export function failureMessage(error: unknown): string {
  const code = error instanceof Error ? error.message : "";
  return Object.hasOwn(MESSAGES, code)
    ? MESSAGES[code as OrganizationCode]
    : MESSAGES.ORG_UNAVAILABLE;
}
