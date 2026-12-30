// Amble daemon home: keep the application's default data separate from the original application's.
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";

/** Default daemon home, relative to the user's home directory. */
export const DEFAULT_HOME_DIRECTORY = ".amble";
/** Home used by Amble builds before the Amble rename. An existing one is kept, never moved. */
export const PREVIOUS_HOME_DIRECTORY = ".lyre-foundation";

function expandHomeDir(input: string): string {
  if (input.startsWith("~/")) {
    return path.join(os.homedir(), input.slice(2));
  }
  if (input === "~") {
    return os.homedir();
  }
  return input;
}

function resolveDefaultHome(): string {
  const current = path.join(os.homedir(), DEFAULT_HOME_DIRECTORY);
  if (existsSync(current)) return current;
  // An installation that predates the rename keeps using its data in place.
  const previous = path.join(os.homedir(), PREVIOUS_HOME_DIRECTORY);
  return existsSync(previous) ? previous : current;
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
