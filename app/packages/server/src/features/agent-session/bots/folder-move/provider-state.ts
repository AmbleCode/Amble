// Provider state that is filed by folder and would be left behind by a move. Claude Code keeps a
// folder's memory beside its transcripts; it is copied to the new place and never removed.
import { randomUUID } from "node:crypto";
import { cp, lstat, rename } from "node:fs/promises";
import path from "node:path";
import { claudeProjectDirSync } from "../../../../server/agent/providers/claude/project-dir.js";

const isFolder = (folder: string) =>
  lstat(folder).then(
    (stat) => stat.isDirectory(),
    (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT" || error.code === "ENOTDIR") return false;
      throw error;
    },
  );

/**
 * Brings each Claude Code home's memory for `from` over to `to`. Memory already filed under `to`
 * is kept under a new name first, so nothing is overwritten. Links are not followed or copied.
 */
export async function copyClaudeMemory(
  homes: Iterable<string>,
  from: string,
  to: string,
): Promise<void> {
  for (const configDir of new Set(homes)) {
    const source = path.join(claudeProjectDirSync(from, { configDir }), "memory");
    if (!(await isFolder(source))) continue;
    const target = path.join(claudeProjectDirSync(to, { configDir }), "memory");
    if (await isFolder(target))
      await rename(target, `${target}.replaced-${Date.now()}-${randomUUID().slice(0, 8)}`);
    await cp(source, target, {
      recursive: true,
      errorOnExist: true,
      force: false,
      filter: async (entry) => !(await lstat(entry)).isSymbolicLink(),
    });
  }
}
