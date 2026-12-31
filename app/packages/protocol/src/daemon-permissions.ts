// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// Extracted by Amble from messages.ts; permission values and existing exports are unchanged.
import { z } from "zod";
import { DAEMON_PERMISSIONS, KNOWN_PERMISSIONS } from "./daemon-permission-names.js";

export { DAEMON_PERMISSIONS, withoutUnknownPermissions } from "./daemon-permission-names.js";

export const DaemonPermissionSchema = z.enum(DAEMON_PERMISSIONS);
export type DaemonPermission = z.infer<typeof DaemonPermissionSchema>;

/**
 * The permissions a host grants a Full Access Owner device: every permission except
 * `app.share`, which stays a separate app-invitation permission (owners share through
 * `access.manage`). Kept beside the permission list so server admission, the CLI and the
 * app all list and import the same set.
 */
export const FULL_ACCESS_PERMISSIONS: readonly DaemonPermission[] = DAEMON_PERMISSIONS.filter(
  (permission) => permission !== "app.share",
);

/**
 * For permission lists received from another Amble, which may be newer: drops names this version
 * does not know instead of refusing the whole message. Never use it on a request that grants
 * access.
 */
export function receivedPermissions<T extends z.ZodType>(list: T) {
  return z.preprocess(
    (value) =>
      Array.isArray(value)
        ? value.filter((item) => typeof item !== "string" || KNOWN_PERMISSIONS.has(item))
        : value,
    list,
  );
}
