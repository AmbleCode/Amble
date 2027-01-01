// Added by Amble Contributors. See app/MODIFICATIONS.md.
import { rename } from "node:fs/promises";
import path from "node:path";
import { configuredSubscriptionCopy, type ProviderCopyConfig } from "./index.js";

type ConfiguredProviders = Readonly<Record<string, ProviderCopyConfig | undefined>> | undefined;

/**
 * Move the folders of subscription copies aside before they are removed, so deleting the copy
 * cannot take its sign-in and conversations with it. For a client that never told the person the
 * folder goes. A folder in use cannot be moved, which stops the removal. Returns the undo.
 */
export async function keepCopyFolders(
  paseoHome: string,
  providers: ConfiguredProviders,
  removing: readonly string[],
): Promise<() => Promise<void>> {
  const moved: Array<[from: string, to: string]> = [];
  const restore = async () => {
    for (const [from, to] of moved.splice(0)) await rename(to, from);
  };
  try {
    for (const id of removing) {
      if (!configuredSubscriptionCopy(paseoHome, id, providers?.[id])) continue;
      const folder = path.join(path.resolve(paseoHome), "providers", id);
      // A provider id has no dots, so no copy can be given this folder.
      const kept = `${folder}.removed-${Date.now()}`;
      try {
        await rename(folder, kept);
        moved.push([folder, kept]);
      } catch (error) {
        // A copy that never launched has no folder.
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
    }
  } catch (error) {
    await restore();
    throw error;
  }
  return restore;
}

/**
 * Remove providers at a client's request. A copy with its own folder stays while a conversation
 * uses it, and a client that does not show what removal deletes leaves the folder on disk.
 */
export async function removeProvidersSafely<T>(
  input: {
    paseoHome: string;
    providers: ConfiguredProviders;
    removing: readonly string[];
    clientShowsDeletion: boolean;
    isInUse: (id: string) => Promise<boolean>;
  },
  apply: () => T | Promise<T>,
): Promise<T> {
  for (const id of input.removing) {
    if (input.providers?.[id]?.instanceDir && (await input.isInUse(id)))
      throw new Error("Switch conversations using this account before removing it.");
  }
  const restore = input.clientShowsDeletion
    ? undefined
    : await keepCopyFolders(input.paseoHome, input.providers, input.removing);
  try {
    return await apply();
  } catch (error) {
    await restore?.();
    throw error;
  }
}
