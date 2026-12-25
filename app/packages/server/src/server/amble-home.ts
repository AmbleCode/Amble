// Amble daemon home: keep the application's default data separate from the original application's.
import os from "node:os";
import path from "node:path";

/** Default daemon home, relative to the user's home directory. */
export const DEFAULT_HOME_DIRECTORY = ".amble";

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
  return path.join(os.homedir(), DEFAULT_HOME_DIRECTORY);
}

export function resolveAmbleHomePath(env: Readonly<NodeJS.ProcessEnv> = process.env): string {
  // AMBLE_HOME is the daemon home override. Earlier environment names and home folders are not
  // read (ADR-0453).
  const raw = env.AMBLE_HOME;
  return raw === undefined ? resolveDefaultHome() : path.resolve(expandHomeDir(raw));
}

export function resolveAmbleHome(env: NodeJS.ProcessEnv = process.env): string {
  return resolveAmbleHomePath(env);
}
