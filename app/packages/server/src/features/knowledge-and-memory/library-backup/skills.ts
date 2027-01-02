import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import {
  listFilesRecursive,
  readManagedFilesManifest,
  type SkillTargets,
} from "../../../server/orchestration-skills/index.js";
import { scanSkillText } from "../../agent-learning/skill-authoring/skill-guard.js";
import {
  holdsSecret,
  isSecretFile,
  isSkillFilePath,
  isSkillName,
  MAX_SKILL_FILE_BYTES,
  MAX_SKILL_FILES,
  SKILL_ROOTS,
  type BackupSkill,
  type SkillRoot,
} from "./format.js";

const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

export function skillRootDir(targets: SkillTargets, root: SkillRoot): string {
  if (root === "codex") return targets.codexDir;
  // `installDirs` is ordered: shared agents, Claude, Gemini.
  return targets.installDirs[root === "agents" ? 0 : root === "claude" ? 1 : 2]!;
}

/** Skill names that ship with Amble. They are reinstalled by Amble, not by a backup. */
export async function bundledSkillNames(targets: SkillTargets): Promise<Set<string>> {
  const names = new Set<string>();
  for (const dir of [targets.sourceDir, targets.libraryDir]) {
    if (!dir) continue;
    for (const name of await readDirectory(dir)) names.add(name.toLowerCase());
  }
  return names;
}

async function readDirectory(dir: string): Promise<string[]> {
  try {
    return (await fs.readdir(dir)).sort();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

const exists = (file: string) =>
  fs.lstat(file).then(
    () => true,
    () => false,
  );

async function readSkillFiles(directory: string): Promise<BackupSkill["files"] | string> {
  const names = (await listFilesRecursive(directory))
    .map((file) => file.split(path.sep).join("/"))
    .sort();
  if (names.length > MAX_SKILL_FILES) return "too many files";
  const files: BackupSkill["files"] = [];
  for (const name of names) {
    if (isSecretFile(name)) return "holds a key or credentials file";
    if (!isSkillFilePath(name)) return "has a file name that cannot be restored";
    const file = path.join(directory, name);
    if ((await fs.lstat(file)).size > MAX_SKILL_FILE_BYTES) return "a file is too large";
    let content: string;
    try {
      content = decoder.decode(await fs.readFile(file));
    } catch {
      return "has a file that is not text";
    }
    if (content.includes("\0")) return "has a file that is not text";
    if (holdsSecret(content)) return "looks like it holds a password or key";
    files.push({ path: name, content });
  }
  return files;
}

/** The person's own computer skills. Links and Amble-managed copies are left where they are. */
export async function readOwnSkills(targets: SkillTargets) {
  const bundled = await bundledSkillNames(targets);
  const skills: BackupSkill[] = [];
  const skipped: Array<{ name: string; reason: string }> = [];
  for (const root of SKILL_ROOTS) {
    const rootDir = skillRootDir(targets, root);
    for (const name of await readDirectory(rootDir)) {
      if (name.startsWith(".") || bundled.has(name.toLowerCase())) continue;
      const directory = path.join(rootDir, name);
      const info = await fs.lstat(directory);
      if (!info.isDirectory() || !(await exists(path.join(directory, "SKILL.md")))) continue;
      if (await readManagedFilesManifest(directory)) continue;
      const files = isSkillName(name) ? await readSkillFiles(directory) : "unsupported name";
      if (typeof files === "string") skipped.push({ name: `${name} (${root})`, reason: files });
      else skills.push({ root, name, files });
    }
  }
  return { skills, skipped };
}

export interface SkillCheck {
  status: "new" | "exists" | "blocked";
  note?: string;
  flagged?: boolean;
}

function refusal(skill: BackupSkill, bundled: Set<string>): string | null {
  if (!isSkillName(skill.name)) return "unsafe name";
  if (bundled.has(skill.name.toLowerCase())) return "uses the name of an Amble skill";
  const seen = new Set<string>();
  for (const file of skill.files) {
    if (!isSkillFilePath(file.path)) return "unsafe file path";
    if (isSecretFile(file.path)) return "holds a key or credentials file";
    if (holdsSecret(file.content)) return "looks like it holds a password or key";
    if (Buffer.byteLength(file.content, "utf8") > MAX_SKILL_FILE_BYTES)
      return "a file is too large";
    const key = file.path.toLowerCase();
    if (seen.has(key)) return "repeats a file";
    seen.add(key);
  }
  return skill.files.some((file) => file.path === "SKILL.md") ? null : "has no SKILL.md";
}

export async function checkSkill(
  targets: SkillTargets,
  skill: BackupSkill,
  bundled: Set<string>,
): Promise<SkillCheck> {
  const reason = refusal(skill, bundled);
  if (reason) return { status: "blocked", note: reason };
  if (await exists(path.join(skillRootDir(targets, skill.root), skill.name)))
    return { status: "exists" };
  const report = scanSkillText(skill.files.map((file) => file.content).join("\n"));
  if (report.severity === "none") return { status: "new" };
  return { status: "new", flagged: true, note: report.findings[0]?.message };
}

/**
 * Adds one checked skill. It is written beside its final place and renamed in, so a failure leaves
 * nothing half-made, and a folder that already has the name is never written into.
 */
export async function writeSkill(targets: SkillTargets, skill: BackupSkill): Promise<void> {
  const rootDir = skillRootDir(targets, skill.root);
  await fs.mkdir(rootDir, { recursive: true });
  const staging = path.join(rootDir, `.restore-${randomUUID()}`);
  await fs.mkdir(staging);
  try {
    for (const file of skill.files) {
      const target = path.join(staging, ...file.path.split("/"));
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, file.content, { encoding: "utf8", flag: "wx" });
    }
    const destination = path.join(rootDir, skill.name);
    if (await exists(destination)) throw new Error("SKILL_EXISTS");
    await fs.rename(staging, destination);
  } finally {
    await fs.rm(staging, { recursive: true, force: true });
  }
}
