import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";

import { RENAMED_SKILLS } from "./skill-names.js";
import type { SkillTargets } from "./operations.js";

// Keep the existing ownership marker so previous installations remain recognizable.
const MANIFEST = ".paseo-managed-files.json";

async function unchangedManagedSkill(directory: string): Promise<boolean> {
  // A rename must never follow links, including links in user-added companion files.
  async function regularTree(folder: string): Promise<boolean> {
    const info = await fs.lstat(folder).catch(() => null);
    if (!info?.isDirectory() || info.isSymbolicLink()) return false;
    for (const entry of await fs.readdir(folder, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) return false;
      if (entry.isDirectory()) {
        if (!(await regularTree(path.join(folder, entry.name)))) return false;
      } else if (!entry.isFile()) return false;
    }
    return true;
  }
  if (!(await regularTree(directory))) return false;
  const raw = await fs.readFile(path.join(directory, MANIFEST), "utf8").catch(() => null);
  if (raw === null) return false;
  let manifest: { version?: unknown; files?: Record<string, unknown> };
  try {
    manifest = JSON.parse(raw);
  } catch {
    return false;
  }
  if (manifest?.version !== 1 || !manifest.files || typeof manifest.files !== "object")
    return false;
  if (typeof manifest.files["SKILL.md"] !== "string") return false;
  for (const [relative, expected] of Object.entries(manifest.files)) {
    if (
      path.isAbsolute(relative) ||
      relative.split(/[\\/]/u).some((part) => !part || part === "." || part === "..") ||
      typeof expected !== "string"
    )
      return false;
    const content = await fs.readFile(path.join(directory, relative)).catch(() => null);
    if (!content || createHash("sha256").update(content).digest("hex") !== expected) return false;
  }
  return true;
}

/** Move intact managed copies, retaining companion files and never replacing a destination. */
export async function renameInstalledSkills(
  targets: SkillTargets,
  desired: ReadonlySet<string>,
): Promise<ReadonlySet<string>> {
  const roots: string[] = [];
  for (const root of [...targets.installDirs, targets.codexDir]) {
    const rootInfo = await fs.lstat(root).catch(() => null);
    if (!rootInfo?.isDirectory() || rootInfo.isSymbolicLink()) continue;
    const canonical = await fs.realpath(root);
    const expectedRoot = path.resolve(root);
    if (
      process.platform === "win32"
        ? canonical.toLowerCase() !== expectedRoot.toLowerCase()
        : canonical !== expectedRoot
    )
      continue;
    roots.push(root);
  }
  // Decide conflicts before moving anything, so a skipped refresh cannot leave
  // another provider's renamed folder with the old frontmatter.
  const blocked = new Set<string>();
  for (const root of roots) {
    for (const [previous, current] of Object.entries(RENAMED_SKILLS)) {
      if (!desired.has(current)) continue;
      const source = path.join(root, previous);
      const destination = path.join(root, current);
      if (
        (await fs.lstat(source).catch(() => null)) &&
        (await fs.lstat(destination).catch(() => null)) &&
        !(await unchangedManagedSkill(destination))
      )
        blocked.add(current);
    }
  }
  for (const root of roots) {
    for (const [previous, current] of Object.entries(RENAMED_SKILLS)) {
      if (!desired.has(current) || blocked.has(current)) continue;
      const source = path.join(root, previous);
      const destination = path.join(root, current);
      if (await fs.lstat(destination).catch(() => null)) continue;
      if (!(await unchangedManagedSkill(source))) continue;
      // Atomic within this root; an interrupted refresh is repaired by normal sync.
      await fs.rename(source, destination);
    }
  }
  return blocked;
}
