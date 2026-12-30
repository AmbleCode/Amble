import { realpath, stat } from "node:fs/promises";
import path from "node:path";
import { findExecutableWithoutProbing } from "../../../executable-resolution/executable-resolution.js";
import type { LanguageDefinition, LanguageServerCandidate } from "./catalog.js";

export interface FoundServer {
  name: string;
  args: readonly string[];
  executable: string;
  source: "project" | "computer";
}

export function isInside(root: string, target: string): boolean {
  const relative = path.relative(root, target);
  return relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

async function isFile(candidate: string): Promise<boolean> {
  try {
    return (await stat(candidate)).isFile();
  } catch {
    return false;
  }
}

async function inProject(root: string, server: LanguageServerCandidate): Promise<string | null> {
  for (const folder of server.projectFolders) {
    const base = path.join(root, folder, server.name);
    const names = process.platform === "win32" ? [`${base}.cmd`, `${base}.exe`] : [base];
    for (const name of names) if (await isFile(name)) return name;
  }
  return null;
}

export type FindOnPath = (name: string, root: string) => Promise<string | null>;

const findOnPath: FindOnPath = (name, root) => findExecutableWithoutProbing(name, { cwd: root });

/**
 * Every installed server for a language, the computer's own first. Looking never runs a program:
 * version probes would run it before anyone had allowed it.
 */
export async function discoverServers(
  root: string,
  language: LanguageDefinition,
  onPath: FindOnPath = findOnPath,
): Promise<FoundServer[]> {
  const computer: FoundServer[] = [];
  const project: FoundServer[] = [];
  for (const server of language.servers) {
    const installed = await onPath(server.name, root);
    for (const executable of [installed, await inProject(root, server)]) {
      if (!executable) continue;
      // A PATH entry can point back into the project; say where the program really lives.
      const real = await realpath(executable).catch(() => executable);
      const source = isInside(root, executable) || isInside(root, real) ? "project" : "computer";
      const found = { name: server.name, args: server.args, executable, source } as const;
      (source === "project" ? project : computer).push(found);
    }
  }
  return [...computer, ...project];
}
