import { lstat, readFile } from "node:fs/promises";
import path from "node:path";
import { ACT_SIGNOFF_FILE, ActSignoffSchema } from "./contracts.js";

/**
 * Is the threat-model sign-off record present and valid? The Owner adds `act-signoff.json` to the host's
 * auto-review folder (ADR-0183 documents the format); Amble never creates, edits or copies it. Anything
 * else (missing, a link, too large, wrong text, unreadable) is "not signed off".
 */
export async function readActSignoff(directory: string): Promise<boolean> {
  try {
    const file = path.join(directory, ACT_SIGNOFF_FILE);
    const stat = await lstat(file);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 4096) return false;
    return ActSignoffSchema.safeParse(JSON.parse(await readFile(file, "utf8"))).success;
  } catch {
    return false;
  }
}
