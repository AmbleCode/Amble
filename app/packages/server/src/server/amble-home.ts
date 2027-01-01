// Amble daemon home: keep the application's default data separate from the original application's.
// oxlint-disable-next-line paseo/no-sync-io -- the home is resolved synchronously, before anything else
import { existsSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

/** Default daemon home, relative to the user's home directory. */
export const DEFAULT_HOME_DIRECTORY = ".amble";
/** Home used by Amble builds before the Amble rename. An existing one is kept, never moved. */
export const PREVIOUS_HOME_DIRECTORY = ".lyre-foundation";

/** Files only a daemon writes into its home. Their presence makes a folder a data home. */
export const DAEMON_HOME_MARKERS: ReadonlySet<string> = new Set([
  "daemon-keypair.json",
  "server-id",
  "local-credential",
  "hub-relationship.json",
  "lyre.pid",
  "amble.pid",
  "paseo.pid",
  "amble-migration.json",
]);

/** Whether a `config.json` is a daemon's: other tools use the same file name. */
export function isDaemonConfigText(text: string): boolean {
  try {
    const config = JSON.parse(text.replace(/^\uFEFF/, "")) as {
      version?: unknown;
      daemon?: unknown;
    } | null;
    return config?.version === 1 && typeof config.daemon === "object" && config.daemon !== null;
  } catch {
    return false;
  }
}

/** Whether a daemon has used this folder, as opposed to one that merely exists. */
export function isDaemonHome(folder: string): boolean {
  for (const name of DAEMON_HOME_MARKERS) {
    if (existsSync(path.join(folder, name))) return true;
  }
  try {
    return isDaemonConfigText(readFileSync(path.join(folder, "config.json"), "utf8"));
  } catch {
    return false;
  }
}

function expandHomeDir(input: string): string {
  if (input.startsWith("~/")) {
    return path.join(os.homedir(), input.slice(2));
  }
  if (input === "~") {
    return os.homedir();
  }
  return input;
}

export function resolveDefaultHome(userHome: string = os.homedir()): string {
  const current = path.join(userHome, DEFAULT_HOME_DIRECTORY);
  if (isDaemonHome(current)) return current;
  // An installation that predates the rename keeps using its data in place, also when something
  // else, such as an earlier build's native exports, has since created the new folder.
  const previous = path.join(userHome, PREVIOUS_HOME_DIRECTORY);
  if (!existsSync(previous)) return current;
  return !existsSync(current) || isDaemonHome(previous) ? previous : current;
}

export function resolveAmbleHomePath(env: Readonly<NodeJS.ProcessEnv> = process.env): string {
  // COMPAT(ambleHomeEnv): AMBLE_HOME is the daemon home override. LYRE_HOME and PASEO_HOME
  // remain fallbacks for existing scripts and installs; remove them after 2027-03-20.
  // A blank value counts as unset: path.resolve("") is the working directory.
  const raw = [env.AMBLE_HOME, env.LYRE_HOME, env.PASEO_HOME].find((value) => value?.trim());
  return raw === undefined ? resolveDefaultHome() : path.resolve(expandHomeDir(raw));
}

export function resolveAmbleHome(env: NodeJS.ProcessEnv = process.env): string {
  return resolveAmbleHomePath(env);
}
