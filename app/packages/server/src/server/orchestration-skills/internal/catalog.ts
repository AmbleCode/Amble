import { createHash, randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import {
  readBoundedExplorerFile,
  resolveExplorerFilePath,
  listExplorerMetadataEntriesSync,
  readExplorerFileBytes,
  getExplorerFileVersion,
} from "../../file-explorer/service.js";
import type { SkillTargets } from "./operations.js";

const MAX_CONTENT_BYTES = 128 * 1024;
const MAX_RELATED_FILES = 32;
const SKILL_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/u;
type RootKind = "amble" | "agents" | "claude" | "codex" | "github";
const ROOTS: readonly RootKind[] = ["amble", "agents", "claude", "codex"];

export interface SkillCatalogItem {
  id: string;
  name: string;
  description: string;
  source: "amble" | "user" | "project";
  scope: "computer" | "project";
  projectId?: string;
  projectName?: string;
  providers: string[];
  installed: boolean;
  editable: boolean;
  removable: boolean;
  revision: string;
  /** Present only on skill-library entries. */
  library?: {
    group: "built-in" | "optional";
    category: string;
    hasScripts: boolean;
    needsHermes?: boolean;
  };
}

export interface SkillCatalogDetail extends SkillCatalogItem {
  content: string;
  files: string[];
}
export interface SkillCatalogConfiguration {
  id: string;
  revision: string;
  files: { path: string; content: string; digest: string }[];
  complete: boolean;
  missingCompanions: number;
  packageDigest: string;
}

/** Roots come only from the host's registered projects, never from a client path. */
export interface SkillCatalogProject {
  projectId: string;
  projectName: string;
  rootPath: string;
}

const PROJECT_ROOTS: readonly Exclude<RootKind, "amble">[] = [
  "agents",
  "claude",
  "codex",
  "github",
];

function projectSkillRoot(project: SkillCatalogProject, kind: RootKind): string {
  if (kind === "amble") throw new Error("SKILL_CATALOG_INVALID_ID");
  return path.join(project.rootPath, `.${kind}`, "skills");
}

function rootFor(targets: SkillTargets, kind: RootKind): string {
  if (kind === "amble") return targets.sourceDir;
  // installDirs are ordered: the shared agents root, then Claude's.
  if (kind === "agents") return targets.installDirs[0]!;
  if (kind === "claude") return targets.installDirs[1]!;
  return targets.codexDir;
}
function sourceFor(kind: RootKind, project?: SkillCatalogProject): SkillCatalogItem["source"] {
  if (project) return "project";
  if (kind === "amble") return "amble";
  return "user";
}

function parseId(targets: SkillTargets, id: string, project?: SkillCatalogProject) {
  const [kind, name, extra] = id.split(":");
  if (
    extra !== undefined ||
    !(project ? PROJECT_ROOTS : ROOTS).some((root) => root === kind) ||
    !name ||
    !SKILL_NAME.test(name)
  )
    throw new Error("SKILL_CATALOG_INVALID_ID");
  if (project && kind === "amble") throw new Error("SKILL_CATALOG_INVALID_ID");
  const root = project
    ? projectSkillRoot(project, kind as RootKind)
    : rootFor(targets, kind as RootKind);
  return { kind: kind as RootKind, name, directory: path.join(root, name) };
}

async function safeCatalogRoot(root: string, project?: SkillCatalogProject): Promise<boolean> {
  if (!(await safeRoot(root))) return false;
  if (!project) return true;
  try {
    const relativePath = path.relative(project.rootPath, root);
    const resolved = await resolveExplorerFilePath({ root: project.rootPath, relativePath });
    const actual = path.resolve(resolved);
    const expected = path.resolve(root);
    return process.platform === "win32"
      ? actual.toLowerCase() === expected.toLowerCase()
      : actual === expected;
  } catch {
    return false;
  }
}

async function assertProjectSkillFile(
  project: SkillCatalogProject | undefined,
  file: string,
): Promise<void> {
  if (!project) return;
  const resolved = await resolveExplorerFilePath({
    root: project.rootPath,
    relativePath: path.relative(project.rootPath, file),
  });
  const actual = path.resolve(resolved);
  const expected = path.resolve(file);
  if (
    (process.platform === "win32" ? actual.toLowerCase() : actual) !==
    (process.platform === "win32" ? expected.toLowerCase() : expected)
  )
    throw new Error("SKILL_CATALOG_UNSAFE_ROOT");
}

async function regularSkillFile(directory: string): Promise<string | null> {
  const directoryInfo = await fs.lstat(directory).catch(() => null);
  if (!directoryInfo?.isDirectory() || directoryInfo.isSymbolicLink()) return null;
  const file = path.join(directory, "SKILL.md");
  const info = await fs.lstat(file).catch(() => null);
  if (!info?.isFile() || info.isSymbolicLink() || info.size > MAX_CONTENT_BYTES) return null;
  return file;
}

async function safeRoot(root: string): Promise<boolean> {
  const info = await fs.lstat(root).catch(() => null);
  if (!info?.isDirectory() || info.isSymbolicLink()) return false;
  const canonical = await fs.realpath(root).catch(() => null);
  return (
    canonical !== null &&
    (process.platform === "win32"
      ? canonical.toLowerCase() === path.resolve(root).toLowerCase()
      : canonical === path.resolve(root))
  );
}

async function managedCopy(directory: string): Promise<boolean> {
  return (
    (await fs.lstat(path.join(directory, ".amble-managed-files.json")).catch(() => null)) !== null
  );
}

function revision(content: string): string {
  return createHash("sha256").update(content).digest("hex");
}

function description(content: string): string {
  const frontMatter = /^---\r?\n([\s\S]*?)\r?\n---/u.exec(content)?.[1] ?? "";
  const value = /^description:\s*(.+)$/imu.exec(frontMatter)?.[1]?.trim();
  return value?.replace(/^['"]|['"]$/gu, "").slice(0, 240) || "Skill instructions";
}

function providers(kind: RootKind): string[] {
  if (kind === "codex") return ["Codex"];
  if (kind === "claude") return ["Claude"];
  if (kind === "github") return ["Copilot"];
  return ["Supported agents"];
}

async function readItem(
  targets: SkillTargets,
  id: string,
  installed: ReadonlySet<string>,
  project?: SkillCatalogProject,
): Promise<SkillCatalogDetail | null> {
  const { kind, name, directory } = parseId(targets, id, project);
  const root = project ? projectSkillRoot(project, kind) : rootFor(targets, kind);
  if (!(await safeCatalogRoot(root, project))) return null;
  if (kind !== "amble" && (await managedCopy(directory))) return null;
  const file = await regularSkillFile(directory);
  if (!file) return null;
  const content = project
    ? Buffer.from(
        await readBoundedExplorerFile(
          { root: project.rootPath, relativePath: path.relative(project.rootPath, file) },
          MAX_CONTENT_BYTES,
        ),
      ).toString("utf8")
    : await fs.readFile(file, "utf8");
  if (Buffer.byteLength(content, "utf8") > MAX_CONTENT_BYTES) return null;
  const files: string[] = [];
  async function walk(folder: string, prefix = "", depth = 0): Promise<void> {
    if (depth > 3 || files.length >= MAX_RELATED_FILES) return;
    for (const entry of await fs.readdir(folder, { withFileTypes: true })) {
      if (files.length >= MAX_RELATED_FILES) break;
      if (entry.isSymbolicLink()) continue;
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (
        entry.isFile() &&
        relative.length <= 240 &&
        relative !== "SKILL.md" &&
        !relative.startsWith(".amble-")
      )
        files.push(relative);
      else if (entry.isDirectory()) await walk(path.join(folder, entry.name), relative, depth + 1);
    }
  }
  await walk(directory);
  return {
    id,
    name,
    description: description(content),
    source: sourceFor(kind, project),
    scope: project ? "project" : "computer",
    ...(project ? { projectId: project.projectId, projectName: project.projectName } : {}),
    providers: providers(kind),
    installed: kind === "amble" ? installed.has(name) : true,
    editable: kind !== "amble",
    removable: kind !== "amble" || installed.has(name),
    revision: revision(content),
    content,
    files: files.sort(),
  };
}

/** Only explicit skill roots owned by the existing installation/discovery paths. */
export async function listSkillCatalog(
  targets: SkillTargets,
  installedNames: readonly string[],
  projects: readonly SkillCatalogProject[] = [],
): Promise<SkillCatalogItem[]> {
  const installed = new Set(installedNames);
  const result: SkillCatalogItem[] = [];
  for (const kind of ROOTS) {
    const root = rootFor(targets, kind);
    const entries = await fs.readdir(root, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (!entry.isDirectory() || !SKILL_NAME.test(entry.name)) continue;
      const id = `${kind}:${entry.name}`;
      const detail = await readItem(targets, id, installed);
      if (!detail) continue;
      // Managed copies are represented by the bundle entry, not three clones.
      const { content: _content, files: _files, ...item } = detail;
      result.push(item);
    }
  }
  for (const project of projects) {
    for (const kind of PROJECT_ROOTS) {
      const root = projectSkillRoot(project, kind);
      if (!(await safeCatalogRoot(root, project))) continue;
      const entries = await fs.readdir(root, { withFileTypes: true }).catch(() => []);
      for (const entry of entries) {
        if (!entry.isDirectory() || !SKILL_NAME.test(entry.name)) continue;
        const detail = await readItem(targets, `${kind}:${entry.name}`, installed, project);
        if (!detail) continue;
        const { content: _content, files: _files, ...item } = detail;
        result.push(item);
        if (result.length > 1000) throw new Error("SKILL_CATALOG_TOO_MANY_ENTRIES");
      }
    }
  }
  return result.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

export async function readSkillCatalogEntry(
  targets: SkillTargets,
  id: string,
  installedNames: readonly string[],
  project?: SkillCatalogProject,
): Promise<SkillCatalogDetail | null> {
  return readItem(targets, id, new Set(installedNames), project);
}

function compareConfigurationFileNames(a: string, b: string) {
  if (a === "SKILL.md") return -1;
  if (b === "SKILL.md") return 1;
  return a.localeCompare(b);
}
function configurationRelativePath(prefix: string, name: string) {
  return prefix ? `${prefix}/${name}` : name;
}
/** Selected real package bytes through the existing catalog and bounded filesystem owners. */
export async function readSkillCatalogConfiguration(
  targets: SkillTargets,
  id: string,
  installedNames: readonly string[],
  project?: SkillCatalogProject,
  authorize: () => Promise<boolean> = async () => true,
): Promise<SkillCatalogConfiguration | null> {
  const check = async () => {
    if (!(await authorize())) throw new Error("SKILL_CATALOG_DENIED");
  };
  await check();
  const detail = await readItem(targets, id, new Set(installedNames), project);
  await check();
  if (!detail) return null;
  const { directory } = parseId(targets, id, project);
  const files: SkillCatalogConfiguration["files"] = [];
  const versions: { path: string; revision: string }[] = [];
  let complete = true,
    missingCompanions = 0,
    bytes = 0,
    directories = 0;
  const walk = async (prefix: string, depth: number) => {
    await check();
    if (depth > 3 || directories++ >= 32) {
      complete = false;
      missingCompanions++;
      return;
    }
    const inventory = listExplorerMetadataEntriesSync({
      root: directory,
      relativePath: prefix || ".",
    });
    complete &&= inventory.complete;
    for (const name of inventory.files.sort((a, b) => compareConfigurationFileNames(a, b))) {
      if (name.startsWith(".amble-")) continue;
      if (files.length >= 64) {
        complete = false;
        missingCompanions++;
        break;
      }
      const relativePath = configurationRelativePath(prefix, name);
      if (relativePath.length > 240 || name.startsWith(".")) {
        complete = false;
        missingCompanions++;
        continue;
      }
      try {
        await assertProjectSkillFile(project, path.join(directory, relativePath));
        const file = await readExplorerFileBytes({
          root: directory,
          relativePath,
          maxBytes: 65_536,
        });
        await check();
        if (file.kind !== "text" || file.encoding !== "utf-8" || bytes + file.size > 262_144) {
          complete = false;
          missingCompanions++;
          continue;
        }
        const content = new TextDecoder("utf-8", { fatal: true }).decode(file.bytes);
        files.push({ path: relativePath, content, digest: revision(content) });
        versions.push({ path: relativePath, revision: file.revision });
        bytes += file.bytes.length;
      } catch {
        await check();
        complete = false;
        missingCompanions++;
      }
    }
    for (const name of inventory.directories) {
      if (
        name.startsWith(".") ||
        ["node_modules", "dist", "build"].includes(name) ||
        files.length >= 64 ||
        bytes >= 262_144
      ) {
        complete = false;
        missingCompanions++;
        continue;
      }
      await walk(configurationRelativePath(prefix, name), depth + 1);
    }
  };
  await walk("", 0);
  for (const file of versions) {
    const current = await getExplorerFileVersion({ root: directory, relativePath: file.path });
    await check();
    if (current.status !== "ready" || current.revision !== file.revision)
      throw new Error("SKILL_CATALOG_SOURCE_CHANGED");
  }
  const latest = await readItem(targets, id, new Set(installedNames), project);
  await check();
  if (!latest || latest.revision !== detail.revision)
    throw new Error("SKILL_CATALOG_SOURCE_CHANGED");
  complete &&= files.some((row) => row.path === "SKILL.md");
  return {
    id,
    revision: detail.revision,
    files,
    complete,
    missingCompanions: Math.min(1024, missingCompanions),
    packageDigest: revision(JSON.stringify([id, files, complete, missingCompanions])),
  };
}

/** An owned host skill can change only when the editor's exact revision still matches. */
export async function saveSkillCatalogEntry(
  targets: SkillTargets,
  id: string,
  content: string,
  expectedRevision: string,
  project?: SkillCatalogProject,
): Promise<"saved" | "conflict"> {
  const { kind, directory } = parseId(targets, id, project);
  if (kind === "amble") throw new Error("SKILL_CATALOG_MANAGED_READ_ONLY");
  const root = project ? projectSkillRoot(project, kind) : rootFor(targets, kind);
  if (!(await safeCatalogRoot(root, project))) throw new Error("SKILL_CATALOG_UNSAFE_ROOT");
  if (await managedCopy(directory)) throw new Error("SKILL_CATALOG_MANAGED_READ_ONLY");
  if (!content.trim() || Buffer.byteLength(content, "utf8") > MAX_CONTENT_BYTES)
    throw new Error("SKILL_CATALOG_CONTENT_INVALID");
  const file = await regularSkillFile(directory);
  if (!file) throw new Error("SKILL_CATALOG_NOT_FOUND");
  await assertProjectSkillFile(project, file);
  const originalMode = (await fs.stat(file)).mode & 0o777;
  if (revision(await fs.readFile(file, "utf8")) !== expectedRevision) return "conflict";
  const temporary = path.join(directory, `.SKILL.${randomUUID()}.tmp`);
  try {
    await fs.writeFile(temporary, content, { flag: "wx", mode: originalMode });
    if (
      (await regularSkillFile(directory)) !== file ||
      revision(await fs.readFile(file, "utf8")) !== expectedRevision
    )
      return "conflict";
    await assertProjectSkillFile(project, file);
    await fs.rename(temporary, file);
    return "saved";
  } finally {
    await fs.rm(temporary, { force: true });
  }
}

/** Remove only the skill definition; companion files are deliberately preserved. */
export async function removeSkillCatalogEntry(
  targets: SkillTargets,
  id: string,
  expectedRevision: string,
  project?: SkillCatalogProject,
): Promise<"removed" | "conflict"> {
  const { kind, directory } = parseId(targets, id, project);
  if (kind === "amble") throw new Error("SKILL_CATALOG_MANAGED_READ_ONLY");
  const root = project ? projectSkillRoot(project, kind) : rootFor(targets, kind);
  if (!(await safeCatalogRoot(root, project))) throw new Error("SKILL_CATALOG_UNSAFE_ROOT");
  if (await managedCopy(directory)) throw new Error("SKILL_CATALOG_MANAGED_READ_ONLY");
  const file = await regularSkillFile(directory);
  if (!file) throw new Error("SKILL_CATALOG_NOT_FOUND");
  await assertProjectSkillFile(project, file);
  if (revision(await fs.readFile(file, "utf8")) !== expectedRevision) return "conflict";
  await assertProjectSkillFile(project, file);
  await fs.unlink(file);
  return "removed";
}
