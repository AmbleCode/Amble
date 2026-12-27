export {
  connectComputerUsePrompts,
  createAppAccessPromptBridge,
  handleAppAccessPromptResponse,
} from "./access-host.js";
export type { AppAccessPromptManager, PromptResponder } from "./access-host.js";
export { ComputerUseAppAccessRequests } from "./access-requests.js";
export type { AppAccessEvent, AppAccessResult } from "./access-requests.js";
export { discoverInstalledApps } from "./app-discovery.js";
export {
  isOwnedDesktopAppName,
  parseRunningDesktopApps,
  readOcuText,
  resolveDesktopAppTarget,
  resolveOwnedDesktopIdentity,
} from "./app-identity.js";
export type {
  DesktopAppRefusal,
  DesktopAppTarget,
  OwnedDesktopIdentity,
  RunningDesktopApp,
} from "./app-identity.js";
export { COMPUTER_USE_ERROR_CODES, ComputerUseError, isComputerUseError } from "./errors.js";
export type { ComputerUseErrorCode } from "./errors.js";
export {
  createComputerUseRoutes,
  refuseOwnerWritesWhileAmbleControlled,
  COMPUTER_USE_REQUEST_INVALID,
} from "./owner-routes.js";
export type { ComputerUseRouteDependencies } from "./owner-routes.js";
export {
  COMPUTER_REQUEST_APP_ACCESS_TOOL,
  COMPUTER_USE_TOOL_NAMES,
  computerUseToolSpec,
  decideComputerUseCall,
  isComputerUseToolName,
} from "./policy.js";
export type { ComputerUseDecision, ComputerUseToolName } from "./policy.js";
export { ComputerUseService } from "./service.js";
export { OWNER_TALK_CALLER } from "./service.js";
export { createComputerUseComposition } from "./composition.js";
export { TalkService, launchApplication, isInstantCommand } from "./talk.js";
export type { TalkComputerUse, TalkResponse, TalkServiceDependencies } from "./talk.js";
export {
  gate,
  describeAction,
  matchInstant,
  parseChord,
  planIntent,
  routeUtterance,
  scrollKeys,
} from "./talk-click.js";
export { ComputerControlSession } from "./session.js";
export type { DesktopPreviewSource } from "./desktop-preview.js";
export { COMPUTER_CONTROL_ACTIVE_MS } from "./control.js";
export type {
  ComputerUseResult,
  ComputerUseServiceDependencies,
  ComputerUseState,
  ComputerUseStatus,
} from "./service.js";
export {
  DEFAULT_COMPUTER_USE_SETTINGS,
  isAppAllowlisted,
  MAX_ALLOWED_APPS,
  MAX_APP_NAME_LENGTH,
  ambleControlOf,
  normalizeAmbleControl,
  normalizeAppName,
  normalizeComputerUseSettings,
  widensComputerUse,
} from "./settings.js";
export type { AmbleControlMode, AmbleControlSettings, ComputerUseSettings } from "./settings.js";
export {
  COMPUTER_USE_MINIMUM_MACOS,
  MIN_DARWIN_KERNEL_MAJOR,
  resolveComputerUseSupport,
} from "./support.js";
export type { ComputerUseSupport } from "./support.js";
export { createComputerUseToolBindings } from "./tools.js";
export type { ComputerUseToolBinding } from "./tools.js";
export * from "./bot-access.js";
export { AMBLE_UI_LOCKED, ambleUiLockWindow, type UiLockMessage } from "./ui-lock.js";
