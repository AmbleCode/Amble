export { openProjectMemory, type ProjectMemoryModel, type MemoryState } from "./model";
export { ProjectMemoryPanel } from "./panel";
export { isKnowledgePath, type ProjectBrief } from "./contracts";
export type {
  ProjectMemoryClient,
  BriefRepository,
  BriefSnapshot,
  MemoryScope,
  MemoryProvenance,
} from "./repository";
export { setMemoryKnowledgeVisibility, memoryKnowledgeVisibility } from "./visibility";
export { collectMemoryCaptureSources, type MemoryCaptureSource } from "./capture";
