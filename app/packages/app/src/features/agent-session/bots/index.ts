// The Bots route uses a lazily loaded wrapper exported here. Keeping the screen
// module out of this public entry lets feature modules import model, mention and
// pet helpers without pulling the whole Bots workspace into every chunk.
export { DotsScreen, preloadBotsScreen } from "./screen-entry";
export { RunAuditSection } from "./run-audit";
export { BotRosterRow, useBotRosterActions, type BotRosterActions } from "./roster-menu";
export { BotMentionProvider, resolveMention, type MentionResolution } from "./mentions";
export {
  BotsHostBindingSchema,
  BotsCapabilityPolicySchema,
  BotsProvenanceSchema,
  BotsComputerBindingSchema,
  BotsComputerSourceSchema,
  authorizedSpaceIdsOf,
  canUseBotsSpace,
  effectiveBotsPolicy,
  emptyBotsPolicy,
  buildBotsPageLink,
  readBotsLocation,
  selectBotsLocation,
  type Dot,
  type Space,
  type Page,
  type DotChat,
  type DotsData,
  type BotsHostBinding,
  type BotsCapabilityPolicy,
  type BotsProfileBinding,
  type BotsModelBinding,
  type BotsProvenance,
  type BotsComputerBinding,
  type BotsComputerSource,
} from "./model";

// Bot pets (formerly the bot-pets feature) are part of the Bots public entry.
export * from "./pets";
export { registerAgentMessageScroller } from "./computer/message-scroll";
export { usesBuiltInBrowserOnly } from "./browser-policy";
export { looksLikeSecret } from "./check-ins/model";
export { prepareBotsSchedule } from "./amble-workflows/schedule-enrollment";
export { botsConversationTarget, validateBotsConversationTarget } from "./amble-workflows/target";
export { type EventTriggerEditorSlot } from "./check-ins/section";
