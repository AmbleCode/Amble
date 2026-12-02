import { randomUUID } from "node:crypto";
import { lstat, mkdir, open, realpath, rename, rm } from "node:fs/promises";
import path from "node:path";
import type {
  OrchestrationSkills,
  SkillCatalogProject,
} from "../../../server/orchestration-skills/index.js";
import type { SkillReference, SkillScope } from "./contracts.js";

export interface SkillTarget {
  scope: SkillScope;
  projectId?: string;
  name: string;
}
export interface SkillRecord {
  name: string;
  description: string;
  revision: string;
  content: string;
  files: string[];
}

/**
 * The only write surface the approval queue uses. It is composed over the existing skills
 * catalog (revision-checked save/remove), so the same symlink, managed-copy and project checks apply.
 */
export interface SkillWriterPort {
  list(
    scope: SkillScope,
    projectId?: string,
  ): Promise<{ name: string; description: string; revision: string }[]>;
  read(target: SkillTarget): Promise<SkillRecord | null>;
  create(
    target: SkillTarget,
    content: string,
    references: readonly SkillReference[],
  ): Promise<"created" | "exists">;
  replace(
    target: SkillTarget,
    content: string,
    expectedRevision: string,
  ): Promise<"saved" | "conflict" | "missing">;
  archive(
    target: SkillTarget,
    expectedRevision: string,
  ): Promise<"removed" | "conflict" | "missing">;
}

const WRITE_KIND = "agents";

/** Exclusive creation of a new skill folder inside an already-approved root. */
export async function createSkillFolder(
  root: string,
  name: string,
  content: string,
  references: readonly SkillReference[],
): Promise<"created" | "exists"> {
  const rootInfo = await lstat(root).catch(() => null);
  if (rootInfo && (!rootInfo.isDirectory() || rootInfo.isSymbolicLink()))
    throw new Error("SKILL_AUTHORING_UNSAFE_ROOT");
  await mkdir(root, { recursive: true });
  const canonicalRoot = await realpath(root);
  const directory = path.join(canonicalRoot, name);
  if (path.dirname(directory) !== canonicalRoot) throw new Error("SKILL_AUTHORING_UNSAFE_ROOT");
  if (await lstat(directory).catch(() => null)) return "exists";
  const staging = path.join(canonicalRoot, `.${name}.${randomUUID()}.tmp`);
  try {
    await mkdir(staging, { mode: 0o755 });
    const files = [{ path: "SKILL.md", content }, ...references];
    for (const file of files) {
      const target = path.join(staging, ...file.path.split("/"));
      if (!target.startsWith(staging + path.sep)) throw new Error("SKILL_AUTHORING_UNSAFE_ROOT");
      await mkdir(path.dirname(target), { recursive: true });
      const handle = await open(target, "wx", 0o644);
      try {
        await handle.writeFile(file.content, "utf8");
      } finally {
        await handle.close();
      }
    }
    // Rename refuses to replace a non-empty directory, so a racing creator is reported as "exists".
    await rename(staging, directory).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "EEXIST" || error.code === "ENOTEMPTY" || error.code === "EPERM")
        throw Object.assign(new Error("exists"), { exists: true });
      throw error;
    });
    return "created";
  } catch (error) {
    if ((error as { exists?: boolean }).exists) return "exists";
    throw error;
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

export interface CatalogSkillWriterDeps {
  skills: Pick<
    OrchestrationSkills,
    "listCatalog" | "readCatalog" | "saveCatalog" | "removeCatalog"
  >;
  /** Resolve a currently registered, non-archived project. Unknown projects must return undefined. */
  resolveProject(projectId: string): Promise<SkillCatalogProject | undefined>;
  /** Skill root new skills are created in (`~/.agents/skills` or `<project>/.agents/skills`). */
  resolveCreateRoot(scope: SkillScope, project?: SkillCatalogProject): Promise<string | null>;
}

export function createCatalogSkillWriter(deps: CatalogSkillWriterDeps): SkillWriterPort {
  async function project(target: { scope: SkillScope; projectId?: string }) {
    if (target.scope === "user") return undefined;
    const resolved = target.projectId ? await deps.resolveProject(target.projectId) : undefined;
    if (!resolved) throw new Error("SKILL_AUTHORING_PROJECT_NOT_FOUND");
    return resolved;
  }
  const id = (name: string) => `${WRITE_KIND}:${name}`;
  return {
    async list(scope, projectId) {
      const scoped = await project({ scope, projectId });
      const rows = await deps.skills.listCatalog(scoped ? [scoped] : []);
      return rows
        .filter(
          (row) =>
            row.editable &&
            (scope === "project" ? row.scope === "project" : row.scope === "computer"),
        )
        .map((row) => ({ name: row.name, description: row.description, revision: row.revision }));
    },
    async read(target) {
      const detail = await deps.skills.readCatalog(id(target.name), await project(target));
      return detail && detail.editable
        ? {
            name: detail.name,
            description: detail.description,
            revision: detail.revision,
            content: detail.content,
            files: detail.files,
          }
        : null;
    },
    async create(target, content, references) {
      const scoped = await project(target);
      const root = await deps.resolveCreateRoot(target.scope, scoped);
      if (!root) throw new Error("SKILL_AUTHORING_UNSAFE_ROOT");
      return createSkillFolder(root, target.name, content, references);
    },
    async replace(target, content, expectedRevision) {
      const scoped = await project(target);
      if (!(await deps.skills.readCatalog(id(target.name), scoped))) return "missing";
      return (await deps.skills.saveCatalog(id(target.name), content, expectedRevision, scoped))
        .status === "saved"
        ? "saved"
        : "conflict";
    },
    async archive(target, expectedRevision) {
      const scoped = await project(target);
      if (!(await deps.skills.readCatalog(id(target.name), scoped))) return "missing";
      return (await deps.skills.removeCatalog(id(target.name), expectedRevision, scoped)).status ===
        "removed"
        ? "removed"
        : "conflict";
    },
  };
}
