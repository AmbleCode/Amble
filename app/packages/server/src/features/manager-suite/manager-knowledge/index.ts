export {
  ManagerKnowledgeService,
  createManagerKnowledgeService,
  managerSourceEvidenceDigest,
} from "./service.js";
export {
  ManagerKnowledgeError,
  type ManagerKnowledgePorts,
  type ManagerKnowledgeRequest,
  type ManagerKnowledgeSelection,
  type ManagerKnowledgeSourceAuthority,
  type ManagerKnowledgeAuthority,
} from "./contracts.js";
export { MANAGER_KNOWLEDGE_LIMITS, managerSourceFormat, isManagerSourcePath } from "./formats.js";
export { managerConnectorSnapshotDigest } from "./source.js";
export { decodeManagerContent } from "./content.js";
export type { ManagerExtractedPassages } from "./contracts.js";
