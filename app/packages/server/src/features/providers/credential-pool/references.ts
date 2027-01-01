// Added by Amble Contributors. See app/MODIFICATIONS.md.
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

/** Home folders whose files can name an account: schedules, Bots and their channels. */
const HOME_FOLDERS = ["schedules", "bot", "channel-agent", "slack-agent", "external-bots", "a2a"];
/** Folders under agent storage that hold queued work. Agent records are read through storage. */
const AGENT_FOLDERS = [".multitask", ".manager"];
/** Copies of project files, which name no account and can be very large. */
const SKIPPED = new Set(["bot-checkpoints", "node_modules", ".git"]);
const LARGEST_READ = 16 * 1024 * 1024;

const isMissing = (error: unknown) => (error as NodeJS.ErrnoException).code === "ENOENT";

async function folderNames(folder: string, id: Buffer): Promise<boolean> {
  let entries;
  try {
    entries = await readdir(folder, { withFileTypes: true });
  } catch (error) {
    if (isMissing(error)) return false;
    throw error;
  }
  for (const entry of entries) {
    const target = path.join(folder, entry.name);
    if (entry.isDirectory()) {
      if (!SKIPPED.has(entry.name) && (await folderNames(target, id))) return true;
    } else if (entry.isFile()) {
      try {
        // A file too large to read counts as naming the account: keeping it loses nothing.
        if ((await stat(target)).size > LARGEST_READ) return true;
        if ((await readFile(target)).includes(id)) return true;
      } catch (error) {
        if (!isMissing(error)) throw error;
      }
    }
  }
  return false;
}

/** Whether the saved settings, apart from the account's own entry, name it. */
function settingsName(config: { providers?: Record<string, unknown> }, id: string): boolean {
  const { providers, ...rest } = config;
  const others = Object.entries(providers ?? {}).filter(([key]) => key !== id);
  return JSON.stringify([rest, others]).includes(JSON.stringify(id));
}

/**
 * Whether anything saved on this computer still names the account. An answer that cannot be read
 * throws, so nothing is removed on a guess.
 */
export async function accountIsNamed(input: {
  paseoHome: string;
  agentStoragePath?: string;
  config: { providers?: Record<string, unknown> };
  id: string;
}): Promise<boolean> {
  if (settingsName(input.config, input.id)) return true;
  const agentRoot = input.agentStoragePath ?? path.join(input.paseoHome, "agents");
  const folders = [
    ...HOME_FOLDERS.map((name) => path.join(input.paseoHome, name)),
    ...AGENT_FOLDERS.map((name) => path.join(agentRoot, name)),
  ];
  const id = Buffer.from(input.id);
  for (const folder of folders) if (await folderNames(folder, id)) return true;
  return false;
}
