import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Whether an explicit sign-out has not yet reached the computer. Holds no account data. */
export interface PendingSignOut {
  pending(): boolean;
  set(): void;
  clear(): void;
}

/**
 * The directory is supplied by the trusted desktop profile owner. Written synchronously, so a
 * quit that follows a sign-out at once cannot lose it.
 */
export function createPendingSignOutStore(
  directory: string,
  name = "account-sign-out-pending",
): PendingSignOut {
  const target = join(directory, name);
  let unsaved = false;
  return {
    pending: () => unsaved || existsSync(target),
    set() {
      try {
        mkdirSync(directory, { recursive: true });
        writeFileSync(target, "", { mode: 0o600 });
        unsaved = false;
      } catch {
        unsaved = true;
      }
    },
    clear() {
      unsaved = false;
      try {
        rmSync(target, { force: true });
      } catch {
        // A flag left behind only sends the sign-out again.
      }
    },
  };
}
