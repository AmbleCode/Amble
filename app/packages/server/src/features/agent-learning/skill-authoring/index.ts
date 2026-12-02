export {
  SkillAuthoringService,
  proposalDigest,
  type SkillAuthoringDeps,
  type SkillProposalReview,
  type SkillProposalSummary,
} from "./service.js";
export {
  FileSkillAuthoringPersistence,
  MemorySkillAuthoringPersistence,
  SkillAuthoringStore,
} from "./store.js";
export {
  createCatalogSkillWriter,
  createSkillFolder,
  type CatalogSkillWriterDeps,
  type SkillRecord,
  type SkillTarget,
  type SkillWriterPort,
} from "./writer.js";
export {
  PROJECT_SKILL_DIRECTORIES,
  createProjectSkillTrust,
  createTrustedSkillView,
  type ProjectSkillDirectory,
  type ProjectSkillTrust,
  type SkillLoadDecision,
  type TrustedSkillView,
} from "./trust-gate.js";
export { reviewInstallCandidate, scanIsClean, scanSkillFiles } from "./scan.js";
export { createSkillGuardScanner, scanSkillText } from "./skill-guard.js";
export {
  parseSkillFrontmatter,
  skillReferencePaths,
  validateSkillConformance,
  type ConformanceIssue,
  type ConformanceResult,
} from "./conformance.js";
export {
  MAX_STACKED_SKILLS,
  expandSkillInvocations,
  parseSkillInvocations,
  withSkillCommands,
  type SkillInvocationResult,
} from "./commands.js";
export { SKILL_PROPOSAL_NUDGE, skillProposalNudge } from "./nudges.js";
export { registerSkillAuthoringToolsInScope, type SkillAuthoringToolPort } from "./tools.js";
export { diffSkillContent, type DiffLine, type SkillDiff } from "./diff.js";
export {
  SKILL_AUTHORING_LIMITS,
  SkillAuthoringError,
  type ContentScanner,
  type ScanFinding,
  type ScanOutcome,
  type ScanReport,
  type ScanSeverity,
  type SkillAuthoringPersistence,
  type SkillOwner,
  type SkillPatchEdit,
  type SkillProposalAction,
  type SkillProposalInput,
  type SkillProposalOrigin,
  type SkillReference,
  type SkillScope,
  type StoredSkillProposal,
} from "./contracts.js";

import { SkillAuthoringService, type SkillAuthoringDeps } from "./service.js";

/** Composition helper. The returned functions are the contract used by the learning-loop worker. */
export function createSkillAuthoring(deps: SkillAuthoringDeps) {
  const service = new SkillAuthoringService(deps);
  return {
    service,
    submitSkillProposal: service.submitSkillProposal.bind(service),
    listProposals: service.listProposals.bind(service),
    listSkills: service.listSkills.bind(service),
  };
}
export { createSkillAuthoringHost, type SkillAuthoringHostDeps } from "./composition.js";
