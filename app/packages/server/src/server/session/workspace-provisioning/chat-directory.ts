import { resolveHomeFolder } from "../../home-folder.js";
import { lstat, mkdir, realpath, rmdir } from "node:fs/promises";
import { isAbsolute, join } from "node:path";

// Sessions share a data root. Serialize directory and registry provisioning together,
// so simultaneous first chats cannot register two workspaces for the same directory.
const pending = new Map<string, Promise<unknown>>();

/** Reuses Chats beneath the configured host data owner; never an ambient cwd. */
export async function provisionChatDirectory<T>(
  paseoHome: string,
  provision: (cwd: string) => Promise<T>,
  isRegistered: (cwd: string) => Promise<boolean>,
): Promise<T> {
  if (!isAbsolute(paseoHome)) throw new Error("CHAT_WORKSPACE_CREATE_FAILED");
  const root = resolveHomeFolder(await realpath(paseoHome), "chat-workspaces");
  const previous = pending.get(root) ?? Promise.resolve();
  const operation = previous
    .catch(() => {})
    .then(() => provisionSharedDirectory(root, provision, isRegistered));
  pending.set(root, operation);
  try {
    return await operation;
  } finally {
    if (pending.get(root) === operation) pending.delete(root);
  }
}

async function provisionSharedDirectory<T>(
  root: string,
  provision: (cwd: string) => Promise<T>,
  isRegistered: (cwd: string) => Promise<boolean>,
): Promise<T> {
  await mkdir(root, { mode: 0o700 }).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "EEXIST") throw error;
  });
  const rootStat = await lstat(root);
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) {
    throw new Error("CHAT_WORKSPACE_CREATE_FAILED");
  }
  const cwd = join(root, "Chats");
  let created = true;
  await mkdir(cwd, { mode: 0o700 }).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "EEXIST") throw error;
    created = false;
  });
  const cwdStat = await lstat(cwd);
  if (!cwdStat.isDirectory() || cwdStat.isSymbolicLink()) {
    throw new Error("CHAT_WORKSPACE_CREATE_FAILED");
  }
  try {
    return await provision(cwd);
  } catch (error) {
    // Never delete registered workspaces, user/provider files, or pre-existing paths.
    if (created && !(await isRegistered(cwd).catch(() => true))) await rmdir(cwd).catch(() => {});
    throw error;
  }
}
