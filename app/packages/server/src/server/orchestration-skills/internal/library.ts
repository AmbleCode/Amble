import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import type { SkillCatalogDetail, SkillCatalogItem } from "./catalog.js";
import type { SkillTargets } from "./operations.js";
import {
  listFilesRecursive,
  readManagedFilesManifest,
  retireManagedSkill,
  syncSkills,
} from "./sync.js";

/**
 * The skill library: skills that ship with the host but are off until the owner adds one.
 * Nothing here is read into an agent's context. Adding copies one folder into the same agent
 * skill roots Amble's own skills use; removing deletes only the files that copy wrote and that
 * have not been edited since.
 */

const PREFIX = "library:";
const SKILL_NAME = /^[a-z0-9][a-z0-9._-]{0,99}$/u;

interface LibraryEntry {
  name: string;
  description: string;
  group: "built-in" | "optional";
  category: string;
  hasScripts: boolean;
  needsHermes?: boolean;
}

export function isLibrarySkillId(id: string): boolean {
  return id.startsWith(PREFIX);
}

async function readIndex(targets: SkillTargets): Promise<LibraryEntry[]> {
  if (!targets.libraryDir) return [];
  const raw = await fs
    .readFile(path.join(targets.libraryDir, "index.json"), "utf8")
    .catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
  if (raw === null) return [];
  const parsed = JSON.parse(raw) as { skills: LibraryEntry[] };
  return parsed.skills.filter((entry) => SKILL_NAME.test(entry.name));
}

async function findEntry(targets: SkillTargets, id: string): Promise<LibraryEntry | null> {
  const name = id.slice(PREFIX.length);
  return (await readIndex(targets)).find((entry) => entry.name === name) ?? null;
}

async function isInstalled(targets: SkillTargets, name: string): Promise<boolean> {
  for (const root of targets.installDirs) {
    if (await readManagedFilesManifest(path.join(root, name))) return true;
  }
  return false;
}

/**
 * A library skill cannot replace a folder it does not own: an edited or hand-made skill with the
 * same name anywhere in the agent roots is a conflict and stays untouched.
 */
async function hasConflict(targets: SkillTargets, name: string): Promise<boolean> {
  for (const root of [...targets.installDirs, targets.codexDir]) {
    const directory = path.join(root, name);
    const info = await fs.lstat(directory).catch(() => null);
    if (info && (info.isSymbolicLink() || !(await readManagedFilesManifest(directory)))) {
      return true;
    }
  }
  return false;
}

async function toItem(
  targets: SkillTargets,
  entry: LibraryEntry,
): Promise<{ item: SkillCatalogItem; content: string }> {
  const content = await fs.readFile(path.join(targets.libraryDir!, entry.name, "SKILL.md"), "utf8");
  const installed = await isInstalled(targets, entry.name);
  return {
    content,
    item: {
      id: `${PREFIX}${entry.name}`,
      name: entry.name,
      description: entry.description.slice(0, 240),
      source: "lyre",
      scope: "computer",
      providers: ["Supported agents"],
      installed,
      editable: false,
      removable: installed,
      revision: createHash("sha256").update(content).digest("hex"),
      library: {
        group: entry.group,
        category: entry.category,
        hasScripts: entry.hasScripts,
        ...(entry.needsHermes ? { needsHermes: true } : {}),
      },
    },
  };
}

export async function listLibrarySkills(targets: SkillTargets): Promise<SkillCatalogItem[]> {
  const entries = await readIndex(targets);
  return Promise.all(entries.map(async (entry) => (await toItem(targets, entry)).item));
}

export async function readLibrarySkill(
  targets: SkillTargets,
  id: string,
): Promise<SkillCatalogDetail | null> {
  const entry = await findEntry(targets, id);
  if (!entry) return null;
  const { item, content } = await toItem(targets, entry);
  const files = (await listFilesRecursive(path.join(targets.libraryDir!, entry.name)))
    .map((file) => file.split(path.sep).join("/"))
    .filter((file) => file !== "SKILL.md" && file.length <= 240)
    .sort()
    .slice(0, 32);
  return { ...item, content, files };
}

/**
 * `conflict` means an agent skill folder of that name already exists and Amble did not write it.
 * Nothing is changed in that case: a person's own `pdf` skill is never merged with ours.
 */
export async function installLibrarySkill(
  targets: SkillTargets,
  id: string,
): Promise<"installed" | "conflict"> {
  const entry = await findEntry(targets, id);
  if (!entry) throw new Error("SKILL_CATALOG_NOT_FOUND");
  if (await hasConflict(targets, entry.name)) return "conflict";
  try {
    await syncSkills({
      sourceDir: targets.libraryDir!,
      installDirs: targets.installDirs,
      codexDir: targets.codexDir,
      skillNames: [entry.name],
    });
  } catch (error) {
    // A half-added skill would show as added and fail when an agent opens it.
    await Promise.allSettled(
      targets.installDirs.map((root) => retireManagedSkill(path.join(root, entry.name))),
    );
    throw error;
  }
  return "installed";
}

export interface InstallAllLibrarySkillsResult {
  /** Library entries that are now installed on every active root. */
  installed: number;
  /** Entries that were not installed on any active root before this call. */
  added: number;
  /** Entries left untouched because a folder Amble does not own already has that name. */
  conflicts: string[];
}

/**
 * Installs every library skill that does not conflict with an existing folder. One sync pass copies
 * the whole set; if it fails, copies added by this call are retired so nothing is left half-added.
 */
export async function installAllLibrarySkills(
  targets: SkillTargets,
): Promise<InstallAllLibrarySkillsResult> {
  const entries = await readIndex(targets);
  if (!targets.libraryDir || entries.length === 0) {
    return { installed: 0, added: 0, conflicts: [] };
  }
  const names: string[] = [];
  const conflicts: string[] = [];
  for (const entry of entries) {
    if (await hasConflict(targets, entry.name)) conflicts.push(entry.name);
    else names.push(entry.name);
  }
  const alreadyInstalled = new Set<string>();
  for (const name of names) {
    if (await isInstalled(targets, name)) alreadyInstalled.add(name);
  }
  try {
    await syncSkills({
      sourceDir: targets.libraryDir,
      installDirs: targets.installDirs,
      codexDir: targets.codexDir,
      skillNames: names,
    });
  } catch (error) {
    const newlyAdded = names.filter((name) => !alreadyInstalled.has(name));
    await Promise.allSettled(
      targets.installDirs.flatMap((root) =>
        newlyAdded.map((name) => retireManagedSkill(path.join(root, name))),
      ),
    );
    throw error;
  }
  return {
    installed: names.length,
    added: names.length - alreadyInstalled.size,
    conflicts,
  };
}

export async function removeLibrarySkill(
  targets: SkillTargets,
  id: string,
  expectedRevision: string,
): Promise<"removed" | "conflict"> {
  const entry = await findEntry(targets, id);
  if (!entry) throw new Error("SKILL_CATALOG_NOT_FOUND");
  if ((await toItem(targets, entry)).item.revision !== expectedRevision) return "conflict";
  for (const root of [...targets.installDirs, targets.codexDir]) {
    await retireManagedSkill(path.join(root, entry.name));
  }
  return "removed";
}
