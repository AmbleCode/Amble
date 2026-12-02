import { realpathSync } from "node:fs";
import { resolve, sep } from "node:path";

/** Resolve symlinks; fall back to the literal path when it does not exist. */
function realpathOrSelf(value: string): string {
  const resolved = resolve(value);
  try {
    return realpathSync.native(resolved);
  } catch {
    try {
      return realpathSync(resolved);
    } catch {
      return resolved;
    }
  }
}

/**
 * Strict containment: the real path of `cwd` must equal or sit inside the real path of
 * a registered root. Resolving both stops a symlink inside a root from escaping it
 * (P43-SEC-11). Empty roots are ignored so a missing record cannot allow everything.
 */
export function isWithinAnyRoot(
  roots: readonly (string | null | undefined)[],
  cwd: string,
): boolean {
  const resolvedCwd = realpathOrSelf(cwd);
  return roots.some((root) => {
    if (typeof root !== "string" || root.length === 0) return false;
    const resolvedRoot = realpathOrSelf(root);
    return resolvedCwd === resolvedRoot || resolvedCwd.startsWith(resolvedRoot + sep);
  });
}

/**
 * The single decision for a publish request's `cwd`. A message that carries no `cwd`
 * is allowed here (its handler decides); a blank or undeclared folder is refused
 * (P43-SEC-08).
 */
export function allowsPublishCwd(
  cwd: string | null,
  roots: readonly (string | null | undefined)[],
): boolean {
  if (cwd === null) return true;
  if (cwd.trim().length === 0) return false;
  return isWithinAnyRoot(roots, cwd);
}
