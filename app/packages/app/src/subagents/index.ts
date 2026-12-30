// Modified by Amble Contributors. See app/MODIFICATIONS.md.
export type { SubagentRow } from "./select";
export { selectSubagentsForParent, useSubagentsForParent } from "./select";
export { useArchiveSubagent } from "./use-archive-subagent";
export { useArchiveProviderSubagent } from "./use-archive-provider-subagent";
export { useDetachSubagent } from "./use-detach-subagent";
export { resolveCloseAgentTabPolicy, type CloseAgentTabPolicy } from "./close-tab-policy";
export { isWorkspaceRootAgent } from "./workspace-root-policy";
export {
  useArchiveFinishedSubagents,
  type ArchiveFinishedStatus,
  type UseArchiveFinishedSubagentsInput,
} from "./use-archive-finished";
export { useSubagentSheetTab } from "./sheet-tab";
export { deriveSubagentStatusBucket } from "./track-presentation";
export { useCloseSubagent } from "./use-close-subagent";
export { useSubagentRowsWithCrossHost } from "./cross-host-agents";
export { useSubagentNeedsAnswer } from "./use-needs-answer";
export { useHasCrossHostAgents } from "./cross-host-availability";
