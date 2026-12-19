// COMPAT(permissionsManage): added in Amble v0.2.7. Apps and computers up to v0.2.6 read
// permission lists as a closed set, so `permissions.manage` must never reach them: one unknown
// name makes them drop the whole message. On those versions `access.manage` also allowed changing
// another device's permissions. Remove once the supported floor is v0.2.7.
const PERMISSIONS_MANAGE = "permissions.manage";

function rewritePermissionLists(value: unknown, rewrite: (list: unknown[]) => unknown[]): unknown {
  if (Array.isArray(value)) return value.map((item) => rewritePermissionLists(item, rewrite));
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      (key === "permissions" || key === "grant" || key === "revoke") && Array.isArray(item)
        ? rewrite(item)
        : rewritePermissionLists(item, rewrite),
    ]),
  );
}

/** For a peer that does not know the permission: leaves it out of every permission list. */
export function withoutPermissionsManage<T>(message: T): T {
  return rewritePermissionLists(message, (list) =>
    list.filter((item) => item !== PERMISSIONS_MANAGE),
  ) as T;
}

/** From a computer that does not know the permission: `access.manage` carries it, as before. */
export function withLegacyPermissionsManage<T>(message: T): T {
  return rewritePermissionLists(message, (list) =>
    list.includes("access.manage") && !list.includes(PERMISSIONS_MANAGE)
      ? [...list, PERMISSIONS_MANAGE]
      : list,
  ) as T;
}
