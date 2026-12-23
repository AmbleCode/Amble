// COMPAT(desktopControl): added in Amble v0.2.8. Apps and computers up to v0.2.7 read permission
// lists as a closed set, so `desktop.control` must never reach them: one unknown name makes them
// drop the whole message. Before v0.2.8, `desktop.use` meant both viewing and controlling a
// computer's screen. Remove once the supported floor is v0.2.8.
const DESKTOP_USE = "desktop.use";
const DESKTOP_CONTROL = "desktop.control";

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
export function withoutDesktopControl<T>(message: T): T {
  return rewritePermissionLists(message, (list) =>
    list.filter((item) => item !== DESKTOP_CONTROL),
  ) as T;
}

/** From a computer that does not know the permission: `desktop.use` carried control, as before. */
export function withLegacyDesktopControl<T>(message: T): T {
  return rewritePermissionLists(message, (list) =>
    list.includes(DESKTOP_USE) && !list.includes(DESKTOP_CONTROL)
      ? [...list, DESKTOP_CONTROL]
      : list,
  ) as T;
}
