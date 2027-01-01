import type {
  OrchestrationSkills,
  SkillCatalogDetail,
  SkillCatalogProject,
} from "../../../server/orchestration-skills/index.js";
import {
  SkillAuthoringError,
  type ContentScanner,
  type ScanOutcome,
  type SkillOwner,
  type TrustedDirectoryRecord,
} from "./contracts.js";
import { scanSkillFiles } from "./scan.js";
import type { SkillAuthoringStore } from "./store.js";

/** Project-local skill folders. A repository can ship any of them, so none is trusted by default. */
export const PROJECT_SKILL_DIRECTORIES = [
  ".agents/skills",
  ".claude/skills",
  ".codex/skills",
  ".github/skills",
  ".amble/skills",
  ".lyre/skills",
] as const;
export type ProjectSkillDirectory = (typeof PROJECT_SKILL_DIRECTORIES)[number];

export type SkillLoadDecision =
  | { load: true; reason: "trusted"; scan: ScanOutcome }
  | {
      load: false;
      reason: "untrusted-directory" | "unscanned" | "blocked-by-scan";
      scan?: ScanOutcome;
    };

const keyOf = (projectId: string, directory: string) => `${projectId}\u0000${directory}`;

function assertDirectory(directory: string): asserts directory is ProjectSkillDirectory {
  if (!(PROJECT_SKILL_DIRECTORIES as readonly string[]).includes(directory))
    throw new SkillAuthoringError("SKILL_AUTHORING_INVALID");
}

export interface ProjectSkillTrust {
  isTrusted(projectId: string, directory: string): Promise<boolean>;
  list(projectId: string): Promise<TrustedDirectoryRecord[]>;
  trust(owner: SkillOwner, projectId: string, directory: string): Promise<void>;
  revoke(owner: SkillOwner, projectId: string, directory: string): Promise<void>;
  /**
   * Decide whether one project-local skill may load. Untrusted directories never load. In a
   * trusted directory the content is scanned every time: unscanned or block-recommended content
   * does not load, and "review" loads with its findings available to the caller.
   */
  evaluate(
    projectId: string,
    directory: string,
    files: readonly { path: string; content: string }[],
  ): Promise<SkillLoadDecision>;
}

export function createProjectSkillTrust(deps: {
  store: SkillAuthoringStore;
  scanner?: ContentScanner;
  now?: () => number;
}): ProjectSkillTrust {
  const now = deps.now ?? Date.now;
  const requireOwner = async (owner: SkillOwner) => {
    if (!owner || owner.kind !== "owner" || !owner.ownerId || !(await owner.authorize()))
      throw new SkillAuthoringError("SKILL_AUTHORING_DENIED");
  };
  return {
    isTrusted: (projectId, directory) =>
      deps.store.read((s) => keyOf(projectId, directory) in s.trustedDirectories),
    list: (projectId) =>
      deps.store.read((s) =>
        Object.values(s.trustedDirectories).filter((record) => record.projectId === projectId),
      ),
    async trust(owner, projectId, directory) {
      await requireOwner(owner);
      assertDirectory(directory);
      if (!projectId) throw new SkillAuthoringError("SKILL_AUTHORING_INVALID");
      await deps.store.update((s) => {
        s.trustedDirectories[keyOf(projectId, directory)] = {
          projectId,
          directory,
          trustedAt: now(),
          trustedBy: owner.ownerId,
        };
      });
    },
    async revoke(owner, projectId, directory) {
      await requireOwner(owner);
      await deps.store.update((s) => {
        delete s.trustedDirectories[keyOf(projectId, directory)];
      });
    },
    async evaluate(projectId, directory, files) {
      if (!(await this.isTrusted(projectId, directory)))
        return { load: false, reason: "untrusted-directory" };
      const scan = await scanSkillFiles(deps.scanner, files);
      if (scan.status !== "scanned") return { load: false, reason: "unscanned", scan };
      if (scan.severity === "block-recommended")
        return { load: false, reason: "blocked-by-scan", scan };
      return { load: true, reason: "trusted", scan };
    },
  };
}

const KIND_DIRECTORY: Record<string, ProjectSkillDirectory | undefined> = {
  agents: ".agents/skills",
  claude: ".claude/skills",
  codex: ".codex/skills",
  github: ".github/skills",
};

export interface TrustedSkillView {
  /** Project skills that may load, plus all computer-wide skills. Never lists untrusted project skills. */
  list(
    projects?: readonly SkillCatalogProject[],
  ): Promise<{ name: string; description: string; id: string }[]>;
  read(id: string, project?: SkillCatalogProject): Promise<SkillCatalogDetail | null>;
}

/**
 * The agent-facing loading path (slash commands, injected context). The owner-facing catalog stays
 * unfiltered so the owner can see, review and trust a directory; agents only receive skills that
 * pass this view.
 */
export function createTrustedSkillView(
  skills: Pick<OrchestrationSkills, "listCatalog" | "readCatalog">,
  trust: ProjectSkillTrust,
): TrustedSkillView {
  async function allowed(detail: SkillCatalogDetail | null, project?: SkillCatalogProject) {
    if (!detail) return null;
    if (!project) return detail;
    const directory = KIND_DIRECTORY[detail.id.split(":")[0] ?? ""];
    if (!directory) return null;
    const decision = await trust.evaluate(project.projectId, directory, [
      { path: "SKILL.md", content: detail.content },
    ]);
    return decision.load ? detail : null;
  }
  return {
    async read(id, project) {
      return allowed(await skills.readCatalog(id, project), project);
    },
    async list(projects = []) {
      const rows = await skills.listCatalog(projects);
      const result: { name: string; description: string; id: string }[] = [];
      for (const row of rows) {
        const project = row.projectId
          ? projects.find((candidate) => candidate.projectId === row.projectId)
          : undefined;
        if (row.scope === "project" && !project) continue;
        const detail = await allowed(await skills.readCatalog(row.id, project), project);
        if (detail) result.push({ id: row.id, name: row.name, description: row.description });
      }
      return result;
    },
  };
}
