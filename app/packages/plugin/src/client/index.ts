// Modified by Amble Contributors. See app/MODIFICATIONS.md.
export type {
  PluginHostProps,
  PluginHostNavigationActions,
  PluginTab,
  PluginPanelProps,
  PluginPanelParamsSchema,
  PluginWorkspacePanelParams,
  PluginAgentPanelParams,
  PluginFilePanelParams,
  PluginAgentPanelContribution,
  PluginFilePanelContribution,
  PluginFilePanelProps,
  PluginSurfaceProps,
  PluginScreenProps,
  PluginComposerPillPopoverProps,
  PluginPopoverProps,
  PluginScreenParams,
  PluginOpenScreenInput,
  PluginScreenLocation,
  PluginSidebarItemProps,
  PluginSidebarViewController,
  PluginSidebarViewProps,
  PluginSidebarViewContribution,
  PluginChangesEndpoint,
  PluginChangesComparison,
  PluginChangesMenuContext,
  PluginChangesMenuItemContribution,
  PluginSidebarItemContribution,
  PluginComposerPillItemProps,
  PluginComposerPillItemContribution,
  PluginWorkspaceRowBadgeItemProps,
  PluginWorkspaceRowBadgeItemContribution,
  PluginIcon,
  PluginProviderIconProps,
  PluginPanelLocation,
  PluginOpenPanelOptions,
  PluginWorkspacePanelProps,
  PluginAgentPanelProps,
  PluginClientOpenPanelOptions,
  PluginClientContext,
  PluginClientContribution,
  PluginWorkspacePanelContribution,
  PluginSettingsScreenContribution,
  PluginSurfaceContribution,
  PluginScreenContribution,
  PluginScreenTitle,
  PluginSidebarContribution,
  PluginChatFooterItemProps,
  PluginChatFooterItemContribution,
  PluginCodeBlockContext,
  PluginCodeBlockRenderInput,
  PluginCodeBlockRendererContribution,
  PluginTimelineTransformerContribution,
  PluginTimelineItemProps,
  PluginTimelineRendererContribution,
  PluginCommandCapabilities,
  PluginGlobalCommandContext,
  PluginWorkspaceCommandContext,
  PluginAgentCommandContext,
  PluginCommandCenterActionItem,
  PluginCommandCenterItemContribution,
  PluginClientSlashCommandContribution,
  PluginMarkdownMatcherStyle,
  PluginMarkdownMatcherPressContext,
  PluginMarkdownMatcherContribution,
  SettingsState,
} from "./contracts.js";
export type {
  PluginNotificationOpenEvent,
  PluginNotificationOpenContext,
  PluginNotificationOpenHandler,
} from "./notifications.js";
export type {
  PluginButton,
  PluginButtonBehavior,
  PluginButtonContentProps,
  PluginButtonContext,
  PluginButtonIcon,
  PluginButtonIconProps,
  PluginButtonMenuEntry,
  PluginButtonRegistration,
  PluginComposerPillContribution,
  PluginHeaderButtonContribution,
} from "./buttons.js";
export type { PluginIconProps, PluginSerializableIcon, PluginSvgIcon } from "../icons.js";
export type {
  PluginFile,
  PluginFileBytesState,
  PluginFileEvent,
  PluginFileTextState,
  PluginFileUrlState,
  PluginFileWriteOptions,
} from "./file.js";
export {
  PluginFileConflictError,
  PluginFileDeletedError,
  useFileBytes,
  useFileText,
  useFileUrl,
} from "./file.js";
export { usePaseo } from "./paseo-context.js";
export {
  useAgent,
  useWorkspace,
  useProject,
  useTerminal,
  useWorkspaces,
  useAgents,
  useProjects,
  useTerminals,
} from "./client-state.js";
export { useComposer, useComposers } from "./composer.js";
export type {
  PluginComposer,
  PluginComposerAttachment,
  PluginComposerFocusOptions,
  PluginComposerItemContribution,
  PluginComposerItemProps,
  PluginComposerSelector,
} from "./composer.js";
export type {
  PluginActionContribution,
  PluginActionDeclined,
  PluginActionEvent,
  PluginActionHandler,
  PluginActionHandlerOptions,
  PluginActionScope,
  PluginActionScopeOptions,
  PluginKeybindingContribution,
  PluginKeybindingWhen,
} from "./actions.js";
export { useNewWorkspace } from "./new-workspace.js";
export type {
  PluginNewWorkspace,
  PluginNewWorkspaceItemContribution,
  PluginNewWorkspaceItemProps,
} from "./new-workspace.js";
export { useRpc, useSubscription, type PluginSubscriptionState } from "./rpc-context.js";
export type {
  PluginSubscribeOptions,
  PluginSubscriptionClosed,
  PluginSubscriptionHandle,
} from "../rpc.js";
export interface PluginDictationAudioSourceConfig {
  /** The online host which owns this installed plugin. */
  serverId: string;
  /** Set false when its surface is hidden; hiding stops recording. */
  active?: boolean;
  /** PCM16 little-endian mono at 16 kHz; no network transfer is performed by this hook. */
  onPcmSegment(pcm16Base64: string): void;
  onError?(error: Error): void;
  onInterruption?(): void;
}
export interface PluginDictationAudioSource {
  start(): Promise<void>;
  stop(): Promise<void>;
  volume: number;
}
/** Explicit microphone capture scoped to this installation and its current online host. */
export declare function useDictationAudioSource(
  config: PluginDictationAudioSourceConfig,
): PluginDictationAudioSource;
import type { SettingsDefinition } from "../settings.js";
import type { SettingsState } from "./contracts.js";
import type { ZodType } from "zod";
export declare function useSettings<Schema extends ZodType>(
  definition: SettingsDefinition<Schema>,
): SettingsState<Schema>;

import type {
  PluginActionHandler,
  PluginActionHandlerOptions,
  PluginActionScope,
  PluginActionScopeOptions,
} from "./actions.js";
/**
 * Activates `name` while the component is mounted and `active` holds, inside the surface it is
 * mounted in. A keybinding with `when: { scope: name }` applies only while a scope of that name is
 * active, and the latest active scope wins. A scope inside an unfocused panel or under an open
 * dialog stays inactive. Returns `null` while inactive.
 */
export declare function useActionScope(
  name: string,
  options?: PluginActionScopeOptions,
): PluginActionScope | null;

/**
 * Takes `action` while the component is mounted and its scope is active. The handler in the latest
 * active scope runs first; when it declines, the next one does, then the action's `run`.
 */
export declare function useActionHandler(
  action: string,
  handler: PluginActionHandler,
  options?: PluginActionHandlerOptions,
): void;

/** Configured app host, including hosts that are currently disconnected. */
export interface PluginHostSummary {
  readonly serverId: string;
  readonly label: string;
  readonly status: "idle" | "connecting" | "online" | "offline" | "error";
}
/** Live configured hosts. Supplied by the app's client bundle loader. */
export declare function useHosts(): readonly PluginHostSummary[];
/** Borrow an online host's API under this installation's lifetime. */
export declare function getPaseoClient(serverId: string): import("@getpaseo/client").PaseoApi;
/**
 * Open a URL using Amble's link policy:
 * - HTTP(S) URLs open in the system browser
 * - custom app schemes (such as `vscode://` or `mailto:`) go through platform consent
 * - navigable `amble://` links route inside Amble
 * - blocked or malformed URLs are ignored
 */
export declare function openExternalUrl(url: string): Promise<void>;

export type {
  PeopleCommand,
  PeopleResponse,
  PeopleBoard,
  PeopleTask,
  PeopleWorkspace,
} from "@getpaseo/protocol/account-teams";

/** Account tasks only. No token, host grant, agent execution or filesystem access. */
export type PluginPeopleUnavailableReason =
  | "unsupported-device"
  | "client-outdated"
  | "not-configured"
  | "signing-in"
  | "unreachable";
export interface PluginPeopleAccount {
  readonly active: boolean;
  readonly phase: "loading" | "signed-out" | "unavailable" | "ready";
  /** Why the phase is "unavailable". Absent on older clients. */
  readonly reason?: PluginPeopleUnavailableReason;
  readonly userId: string | null;
  /**
   * "team": people are added and removed in the host app's Team settings, so a plugin offers no
   * member controls of its own. Absent: the plugin's own member commands work.
   */
  readonly membership?: "team";
  /** Changes on account retirement. Key private drafts/data by this entire value. */
  readonly scope: string | null;
  exchange(
    command: import("@getpaseo/protocol/account-teams").PeopleCommand,
  ): Promise<import("@getpaseo/protocol/account-teams").PeopleResponse>;
  /** Random retry identity, not an invitation or a grant. */
  createId(): string;
}
/** beta.105 / teams-people-v1. Inactive surfaces stop their owned account polling. */
export declare function usePeopleAccount(active?: boolean): PluginPeopleAccount;
export { defineTranslations, useTranslation } from "./translations.js";
export type { PluginI18n } from "./translations.js";
export type { PluginText, PluginMessage, PluginTranslations } from "../text.js";

export { useTabState } from "./tab.js";

export { PluginWorkspaceUnavailableError, useWorkspaceLayout } from "./workspace-layout.js";
export type {
  PluginWorkspaceLayout,
  PluginWorkspaceLayoutEvent,
  PluginWorkspaceLayoutState,
  PluginPane,
  PluginLayoutTab,
  PluginTabLocation,
  PluginPanelTarget,
  PluginPanelTargetParams,
  PluginTabPlacement,
  PluginOpenTabOptions,
} from "./workspace-layout.js";

export type { WorkspaceRef, AgentRef, ProjectRef, TerminalRef } from "../refs.js";
export type { Query, Group, GroupKey } from "./query.js";

export type { PluginPaseoApi, PluginProjectHandle, PluginTerminalHandle } from "./reference-api.js";
