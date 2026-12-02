// Modified by Amble Contributors. See app/MODIFICATIONS.md.
export {
  AssistantInlineCodePathLink,
  AssistantMarkdownCodeLink,
  AssistantMarkdownLink,
} from "./link";
export { type AssistantLinkPress, useAssistantLinkPress } from "./link-press-context";
export { LinkifiedText } from "./linkified-text";
export {
  classifyChatFileDestination,
  classifyChatMediaPath,
  type ChatFileDestination,
} from "./dispatch";
export {
  classifyAssistantFileLink,
  normalizeInlinePathTarget,
  type InlinePathTarget,
} from "./parse";
export {
  splitPlainTextLinkSegments,
  type PlainTextLinkSegment,
  type PlainTextLinkSplitOptions,
  type PlainTextLinkTarget,
} from "./plain-text-links";
export {
  AssistantFileLinkResolverProvider,
  useOptionalAssistantFileLinkResolverContext,
  useAssistantFileLinkEnvironment,
  useAssistantFileLinkEnvironmentBridge,
  type AssistantFileLinkResolverProviderProps,
} from "./provider";
export type { AssistantFileLinkSource } from "./resolver";
export {
  useAssistantFileLinkActions,
  useFileLink,
  type AssistantFileLinkInspection,
  type AssistantFileLinkPath,
} from "./use-file-link";

export { createInlinePathOpener } from "./path-open";
export { AssistantFileLinkMenu } from "./enriched-menu";
