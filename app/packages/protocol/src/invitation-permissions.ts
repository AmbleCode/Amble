import { withoutDesktopControl } from "./desktop-control-compat.js";
import { withoutPermissionsManage } from "./permissions-manage-compat.js";

/**
 * COMPAT(invitationPermissions): added in Amble v0.2.10. A pairing code is read by a device that
 * has not said which version it is, and apps up to v0.2.7 refuse a code naming a permission they
 * do not know. So a code, and the reply to redeeming it, name only the permissions every released
 * app knows. The computer still saves the full list the owner approved. Remove once the supported
 * floor is v0.2.8.
 */
export function invitationPermissions<T extends string>(granted: readonly T[]): T[] {
  const readable = withoutPermissionsManage(
    withoutDesktopControl({ permissions: [...granted] }),
  ).permissions;
  // A grant made only of newer names cannot be read by an older app; keep it rather than send none.
  return readable.length > 0 ? readable : [...granted];
}

/**
 * Whether a computer's reply grants what the code asked for. Computers on v0.2.8 and v0.2.9 name a
 * newer permission in the reply that they left out of the code, so both sides are compared the way
 * a code is written.
 */
export function isSameInvitationGrant(
  replied: readonly string[],
  invited: readonly string[],
): boolean {
  const normalized = (list: readonly string[]) =>
    JSON.stringify([...new Set(invitationPermissions(list))].sort());
  return normalized(replied) === normalized(invited);
}
