export { BotsAgentSetupService, BotsAgentSetupInputSchema, describeSetupFailure } from "./setup.js";
export { defaultAlwaysOnSchedule } from "./setup.js";
export type { BotsAgentSetupPorts, BotsAgentSetupInput, BotsAgentSetupReceipt } from "./setup.js";
export { createBotsAgentSetups } from "./published-bots.js";
export {
  applyChordsBotAssignment,
  ChordsBotAssignmentError,
  ChordsBotAssignmentInputSchema,
  chordsBotAssignmentRow,
  removeChordsBotFromDocument,
} from "./management.js";
export type {
  ChordsBotAssignmentErrorCode,
  ChordsBotAssignmentInput,
  BotAssignmentStore,
} from "./management.js";
export { registerBotsAgentToolsInScope, botsAssistantSystemPrompt } from "./tools.js";
export { listBotsElsewhere } from "./other-computers.js";
export type { BotsAgentToolsPort } from "./tools.js";
export { redactBotsAgentDiscovery } from "./redaction.js";
export {
  createChordsBotHardening,
  type ChordsBotHardening,
  type ChordsBotHardeningDeps,
} from "./hardening.js";
export { createGrantComputerApplier, createResumeRuntimeApplier } from "./control.js";
export type {
  ChordsComputerControl,
  ChordsControlPort,
  ChordsRuntimeControl,
  ChordsRuntimeSnapshot,
} from "./control.js";
export { createGrantSpaceApplier } from "./space-grant.js";
export { createFileSpaceCreatorStore, type SpaceCreatorStore } from "./space-creators.js";
export { createPageBindingSync, type PageBindingSync } from "./page-binding-sync.js";
export { createSpaceAccessFollow, watchTurnEnds } from "./space-access-follow.js";
export { readRecordedBots } from "./recorded-bots.js";
export {
  applyChatRunSchedule,
  ensureAlwaysOn,
  ensureAlwaysOnForAgent,
  ALWAYS_ON_OPT_OUT_LABEL,
} from "./always-on.js";
export {
  backfillAlwaysOn,
  createFileAlwaysOnMarkerStore,
  startAlwaysOnBackfill,
} from "./always-on-backfill.js";
