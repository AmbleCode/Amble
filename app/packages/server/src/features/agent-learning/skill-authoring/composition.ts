import os from "node:os";
import path from "node:path";
import type {
  OrchestrationSkills,
  SkillCatalogProject,
} from "../../../server/orchestration-skills/index.js";
import type { ContentScanner, SkillProposalInput, SkillScope } from "./contracts.js";
import { SkillAuthoringService } from "./service.js";
import { createSkillGuardScanner } from "./skill-guard.js";
import { createProjectSkillTrust } from "./trust-gate.js";
import { FileSkillAuthoringPersistence, SkillAuthoringStore } from "./store.js";
import { createCatalogSkillWriter } from "./writer.js";

export interface SkillAuthoringHostDeps {
  /** Host home. State lives in `<home>/skill-authoring/state.json`. */
  home: string;
  skills: Pick<
    OrchestrationSkills,
    "listCatalog" | "readCatalog" | "saveCatalog" | "removeCatalog"
  >;
  /** Registered, non-archived project or undefined. Never throws for an unknown id. */
  resolveProject(projectId: string): Promise<SkillCatalogProject | undefined>;
  /** True only when the agent belongs to that project. Fail closed. */
  agentBelongsToProject(agentId: string, projectId: string): Promise<boolean>;
  /** Tests inject a scanner; the default is the static skill guard. */
  scanner?: ContentScanner;
  userSkillsRoot?: string;
}

/**
 * The one place the skill-authoring service is composed. The static skill guard is the scanner for
 * proposals, owner approval and the project-skill trust gate alike, so an install or approval whose
 * scan is not clean still needs the owner's explicit acknowledgement (see `scan.ts`).
 */
export function createSkillAuthoringHost(deps: SkillAuthoringHostDeps) {
  const scanner = deps.scanner ?? createSkillGuardScanner();
  const store = new SkillAuthoringStore(
    new FileSkillAuthoringPersistence(path.join(deps.home, "skill-authoring", "state.json")),
  );
  const userRoot = deps.userSkillsRoot ?? path.join(os.homedir(), ".agents", "skills");
  const writer = createCatalogSkillWriter({
    skills: deps.skills,
    resolveProject: deps.resolveProject,
    resolveCreateRoot: async (scope: SkillScope, project?: SkillCatalogProject) =>
      scope === "user"
        ? userRoot
        : project
          ? path.join(project.rootPath, ".agents", "skills")
          : null,
  });
  const service = new SkillAuthoringService({
    store,
    writer,
    scanner,
    authorizeSubmit: async (proposedBy: SkillProposalInput["proposedBy"]) =>
      !!proposedBy.projectId &&
      !!(await deps.resolveProject(proposedBy.projectId).catch(() => undefined)) &&
      // ADR-0319: the host's deterministic curator is a reserved principal. Agent tools stamp the
      // caller's own id, so an agent cannot claim it.
      (proposedBy.agentId === "curator" ||
        (await deps
          .agentBelongsToProject(proposedBy.agentId, proposedBy.projectId)
          .catch(() => false))),
  });
  const trust = createProjectSkillTrust({ store, scanner });
  return { service, store, trust, scanner };
}
