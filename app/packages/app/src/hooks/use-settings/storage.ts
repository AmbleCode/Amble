// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { isSyntaxThemeId, type SyntaxThemeId } from "@getpaseo/highlight/themes";
import { iconFirst } from "@/sidebar-nav/icon-order";
import type { ActiveTurnBehavior } from "@getpaseo/protocol/messages";
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  normalizeNotificationPreferences,
  type NotificationPreferences,
} from "@getpaseo/protocol/notification-preferences";
import type { QueryClient } from "@tanstack/react-query";
import type { DesktopSettings } from "@/desktop/settings/desktop-settings";
import type { AppLanguage } from "@/i18n/locales";
import type { SidebarNavPreference } from "@/sidebar-nav";
import {
  DEFAULT_USAGE_PREFERENCES,
  UsagePreferencesSchema,
  type UsagePreferences,
} from "@/usage/preferences";
import {
  DEFAULT_SIDEBAR_CHECKS_DISPLAY,
  type SidebarChecksDisplay,
} from "@/components/sidebar/display-preferences/checks-display";
import {
  DEFAULT_SIDEBAR_ROW_ITEMS,
  isChecksHiddenByLegacyRowItem,
  type SidebarRowItems,
} from "@/components/sidebar/display-preferences/row-items";
import {
  initialContentFontSize,
  initialUiBaseFontSize,
  resolvePresentationCapabilities,
  usesMobileContentFontMigration,
} from "@/constants/presentation";
import { pluginThemeSnapshotSchema, type PluginThemeSnapshot } from "@/plugins/themes/palette";
import {
  DEFAULT_CONTENT_MAX_WIDTH,
  FONT_SIZE,
  PLUGIN_THEME_PREFERENCE,
  THEME_OPTIONS,
  type ThemePreference,
} from "@/styles/theme";
import { z } from "zod";
import { APP_SETTINGS_KEY, LEGACY_SETTINGS_KEY } from "./keys";
import { migrateAppSettings } from "./migrations";
import {
  DEFAULT_DRAFT_PAUSE_DELAY_MS,
  normalizeDraftPauseDelayMs,
  type DraftPauseDelayMs,
} from "@/features/draft-guesses/model";
import {
  createTerminalAppearanceSettingsSchema,
  type TerminalAppearanceSettings,
} from "@/features/workspaces/terminal-appearance";
import { isHideableComposerPill, type HideableComposerPill } from "@/composer/pill-visibility";

export { APP_SETTINGS_KEY } from "./keys";
export const APP_SETTINGS_QUERY_KEY = ["app-settings"];

export type SendShortcut = "enter" | "mod-enter";

export type SendBehavior = ActiveTurnBehavior | "queue";
export type ReleaseChannel = "stable" | "beta";
export type ServiceUrlBehavior = "ask" | "in-app" | "external";
export type WorkspaceTitleSource = "title" | "branch";
export type PullRequestOpenLocation = "main" | "side" | "explorer";
/** What a sidebar workspace row shows in the space to the right of its title. */
export type SidebarWorkspaceTrailing = "diff" | "timestamp" | "none";
export type ComposerIndicatorMode = "context-and-usage" | "context" | "usage";
/** Where the pill rail (tasks, subagents, changes) sits: floating above the composer, or at the top of the chat. */
export type ComposerPillsPosition = "bottom" | "top";
/** How much of an agent's work the chat shows between the user's message and the reply. */
export type ChatDisplay = "full" | "collapseToolCalls" | "collapseTurns";

const ThemePreferenceSchema = z.enum([
  ...THEME_OPTIONS.map((option) => option.name),
  PLUGIN_THEME_PREFERENCE,
]);
/** Where the theme picker lands when the persisted preference cannot be honoured. */
export const DEFAULT_THEME_PREFERENCE = "auto" satisfies ThemePreference;
export const DEFAULT_TERMINAL_SCROLLBACK_LINES = 10_000;
export const MIN_TERMINAL_SCROLLBACK_LINES = 0;
export const MAX_TERMINAL_SCROLLBACK_LINES = 1_000_000;
export function defaultUiBaseFontSize(native: boolean): number {
  return resolvePresentationCapabilities({ isNative: native, isWeb: !native })
    .initialUiBaseFontSize;
}

export const DEFAULT_UI_BASE_FONT_SIZE = initialUiBaseFontSize;
export const MIN_UI_BASE_FONT_SIZE = 10;
export const MAX_UI_BASE_FONT_SIZE = 21;
export function defaultContentFontSize(native: boolean): number {
  return resolvePresentationCapabilities({ isNative: native, isWeb: !native })
    .initialContentFontSize;
}

export const DEFAULT_CONTENT_FONT_SIZE = initialContentFontSize;
export const MIN_CONTENT_FONT_SIZE = 10;
export const MAX_CONTENT_FONT_SIZE = 21;
export const DEFAULT_CODE_FONT_SIZE = 12; // == FONT_SIZE.code
export const MIN_CODE_FONT_SIZE = 9;
export const MAX_CODE_FONT_SIZE = 22; // line-height 1.5×22=33 stays safe
const TerminalAppearanceSettingsSchema = createTerminalAppearanceSettingsSchema({
  minFontSize: MIN_CODE_FONT_SIZE,
  maxFontSize: MAX_CODE_FONT_SIZE,
});
export const MAX_FONT_FAMILY_LENGTH = 200;
export { DEFAULT_CONTENT_MAX_WIDTH };
const WIDE_CONTENT_MAX_WIDTH = 1200;
const legacyContentMaxWidthSchema = clampedNumber(600, 4000);
const contentWidthPresetSchema = z.enum(["default", "wide", "full"]);
export type ContentWidthPreset = z.infer<typeof contentWidthPresetSchema>;
type ContentWidth = ContentWidthPreset | number;

export interface AppSettings {
  experienceMode: "guided" | "developer" | "manager";
  /** Device-local choice of what the composer ring and percentage track. */
  composerIndicatorMode: ComposerIndicatorMode;
  /** Device-local choice of whether the pill rail renders above the composer or on top of the chat list. */
  composerPillsPosition: ComposerPillsPosition;
  /** Device-local list of pill types kept out of the chat's pill row. Empty shows every type. */
  composerHiddenPills: HideableComposerPill[];
  theme: ThemePreference;
  /** Which contributed theme `theme: "plugin"` selects. */
  pluginThemeId: string | null;
  /** The last applied contributed theme, painted until its host's plugins load. */
  pluginThemeSnapshot: PluginThemeSnapshot | null;
  language: AppLanguage;
  sendBehavior: SendBehavior;
  /** A message starting "!" offers to run on the computer. Off: it is an ordinary message. */
  bangCommands: boolean;
  serviceUrlBehavior: ServiceUrlBehavior;
  terminalScrollbackLines: number;
  /** Device-local sparse overrides; missing values follow the theme and mono font. */
  terminalAppearance?: TerminalAppearanceSettings;
  uiFontFamily: string; // "" = platform default UI stack
  monoFontFamily: string; // "" = platform default mono stack
  uiBaseFontSize: number; // clamped px, platform default 14 or 15
  contentFontSize: number; // clamped px, platform default 15 or 16
  codeFontSize: number; // clamped px, default 12
  /** Numbers preserve widths saved before presets were introduced. */
  contentWidth: ContentWidth;
  syntaxTheme: SyntaxThemeId; // default "one"
  workspaceTitleSource: WorkspaceTitleSource;
  sidebarWorkspaceTrailing: SidebarWorkspaceTrailing;
  sidebarRowItems: SidebarRowItems;
  sidebarChecksDisplay: SidebarChecksDisplay;
  /** Plugin workspace row badge items by `<pluginId>/<itemId>`; a missing key shows. */
  sidebarPluginRowBadgeItems: Record<string, boolean>;
  /** Top-level sidebar rows in display order; empty means the default order, all visible. */
  sidebarNavItems: SidebarNavPreference[];
  /** Sidebar footer items in display order; empty means the default order, all visible. */
  sidebarFooterItems: SidebarNavPreference[];
  /** The icons of the sidebar's bottom row in the person's order; empty means the default order. */
  sidebarIconOrder: string[];
  /** 1 once Computers has been moved to the front of a saved order; later moves are kept. */
  sidebarIconOrderRevision: number;
  /** Icons the person keeps behind More; the others take the bottom row while there is room. */
  sidebarIconsInMore: string[];
  /** How usage reads and which windows the sidebar summary shows. */
  usage: UsagePreferences;
  showThinking: boolean;
  autoExpandReasoning: boolean;
  /** Device-local: a light tick when the phone sidebar opens or closes (iOS). */
  sidebarHaptics: boolean;
  /** Device-local: silence this computer's sound while it records a dictation (desktop). */
  muteAudioWhileDictating: boolean;
  /** Device-local: a row of Quick Access apps in the Remote Desktop viewer. null follows the default: on only when there are Quick Access apps. */
  remoteDesktopAppRow: boolean | null;
  /** Device-local: type on the Remote Desktop keyboard and slide across its keys to move the pointer. Off by default. */
  remoteDesktopOneSurfaceKeyboard: boolean;
  /** Device-local: faster pointer travel for quick slides in trackpad mode and on the one-surface keyboard. Off by default. */
  remoteDesktopPointerAcceleration: boolean;
  /** Device-local switches for built-in tools, all on by default. */
  sidebarComputerStats: boolean;
  /** Device-local: a microphone over Remote Desktop that sends what is said to an agent. */
  remoteDesktopAgentVoice: boolean;
  sidebarReplyCosts: boolean;
  /** Device-local opt-in for cost history in a Bot's details. Off by default. */
  botCostHistory: boolean;
  chatDisplay: ChatDisplay;
  chatOutlineEnabled: boolean;
  /** Device-local: after a settled answer, show ghost text for the next prompt and complete past prompts inline. Replaces suggested-reply chips while on. */
  promptSuggestionsEnabled: boolean;
  /** Device-local: show whether the chat's prompt cache is still warm beside the context meter. */
  promptCacheMark: boolean;
  /** Device-local: predict short continuations and message completions when pausing mid-draft. */
  draftGuessesEnabled: boolean;
  /** Device-local: delay in ms after pausing typing before asking for draft guesses. */
  draftGuessesDelayMs: DraftPauseDelayMs;
  vimKeybindings: boolean;
  /** Retained and ignored since 2026-11-15: Manager task mode no longer exists. */
  managerTaskModeEnabled: boolean;
  /** Retained and ignored since 2026-11-15: the Manager view is always available. */
  managerViewEnabled: boolean;
  /** Device-local opt-in for comparing two implementations in isolated worktrees. */
  compareImplementationsEnabled: boolean;
  /** Device-local experimental visibility of account Fork notices. */
  showAccountHandoffMessages: boolean;
  /** Retained and ignored since 2026-11-15: Bots is always on. Saved values still parse. */
  botEnabled: boolean;
  /** Device-local switch for the estimated token-rate label in agent tab tooltips. Off by default. */
  agentTelemetryEnabled: boolean;
  sendShortcut: SendShortcut;
  filePanelAssociations: Record<string, string>;
  /** Desktop-only preferences for implicit opens into the ordinary side pane. */
  openInSidePane: OpenInSidePanePreferences;
  pullRequestOpenLocation: PullRequestOpenLocation;
  notifications: NotificationPreferences;
}

export type AppSettingsUpdate =
  | Partial<AppSettings>
  | ((current: AppSettings) => Partial<AppSettings>);

export interface OpenInSidePanePreferences {
  explorerFiles: boolean;
  diffs: boolean;
  chatFiles: boolean;
  diffFiles: boolean;
  subagents: boolean;
}

export const DEFAULT_OPEN_IN_SIDE_PANE_PREFERENCES: OpenInSidePanePreferences = {
  explorerFiles: false,
  diffs: false,
  chatFiles: false,
  diffFiles: false,
  subagents: false,
};

export interface Settings extends AppSettings {
  manageBuiltInDaemon: boolean;
  releaseChannel: ReleaseChannel;
}

export const DEFAULT_CLIENT_SETTINGS: AppSettings = {
  theme: DEFAULT_THEME_PREFERENCE,
  pluginThemeId: null,
  pluginThemeSnapshot: null,
  language: "system",
  sendBehavior: "steer",
  bangCommands: false,
  serviceUrlBehavior: "ask",
  terminalScrollbackLines: DEFAULT_TERMINAL_SCROLLBACK_LINES,
  terminalAppearance: {},
  uiFontFamily: "",
  monoFontFamily: "",
  uiBaseFontSize: DEFAULT_UI_BASE_FONT_SIZE,
  contentFontSize: DEFAULT_CONTENT_FONT_SIZE,
  codeFontSize: DEFAULT_CODE_FONT_SIZE,
  contentWidth: "default",
  syntaxTheme: "one",
  experienceMode: "developer",
  composerIndicatorMode: "context-and-usage",
  composerPillsPosition: "bottom",
  composerHiddenPills: [],
  workspaceTitleSource: "title",
  sidebarWorkspaceTrailing: "timestamp",
  sidebarRowItems: DEFAULT_SIDEBAR_ROW_ITEMS,
  sidebarChecksDisplay: DEFAULT_SIDEBAR_CHECKS_DISPLAY,
  sidebarPluginRowBadgeItems: {},
  sidebarNavItems: [],
  sidebarFooterItems: [],
  sidebarIconOrder: [],
  sidebarIconOrderRevision: 1,
  sidebarIconsInMore: [],
  usage: DEFAULT_USAGE_PREFERENCES,
  showThinking: true,
  autoExpandReasoning: false,
  sidebarHaptics: true,
  muteAudioWhileDictating: true,
  remoteDesktopAppRow: null,
  remoteDesktopOneSurfaceKeyboard: false,
  remoteDesktopPointerAcceleration: false,
  sidebarComputerStats: true,
  remoteDesktopAgentVoice: false,
  sidebarReplyCosts: true,
  botCostHistory: false,
  chatDisplay: "collapseTurns",
  chatOutlineEnabled: true,
  promptSuggestionsEnabled: false,
  promptCacheMark: true,
  draftGuessesEnabled: false,
  draftGuessesDelayMs: DEFAULT_DRAFT_PAUSE_DELAY_MS,
  vimKeybindings: false,
  managerTaskModeEnabled: false,
  managerViewEnabled: false,
  compareImplementationsEnabled: false,
  showAccountHandoffMessages: false,
  botEnabled: true,
  agentTelemetryEnabled: false,
  sendShortcut: "enter",
  filePanelAssociations: {},
  openInSidePane: DEFAULT_OPEN_IN_SIDE_PANE_PREFERENCES,
  pullRequestOpenLocation: "explorer",
  notifications: DEFAULT_NOTIFICATION_PREFERENCES,
};

export const DEFAULT_APP_SETTINGS: Settings = {
  ...DEFAULT_CLIENT_SETTINGS,
  manageBuiltInDaemon: true,
  releaseChannel: "stable",
};

function clampedNumber(min: number, max: number) {
  return z
    .unknown()
    .transform((value) => parseClampedFontSize(value, { min, max }))
    .pipe(z.number());
}

function sanitizedFontFamily() {
  return z.unknown().transform(sanitizeFontFamily).pipe(z.string());
}

const SidebarRowItemsSchema = z
  .looseObject({
    branch: z.boolean().catch(DEFAULT_SIDEBAR_ROW_ITEMS.branch),
    project: z.boolean().catch(DEFAULT_SIDEBAR_ROW_ITEMS.project),
    host: z.boolean().catch(DEFAULT_SIDEBAR_ROW_ITEMS.host),
    changeRequest: z.boolean().catch(DEFAULT_SIDEBAR_ROW_ITEMS.changeRequest),
    services: z.boolean().optional().catch(undefined),
    labels: z.boolean().catch(DEFAULT_SIDEBAR_ROW_ITEMS.labels),
    waitingCount: z.boolean().catch(DEFAULT_SIDEBAR_ROW_ITEMS.waitingCount),
    heartbeats: z.boolean().catch(DEFAULT_SIDEBAR_ROW_ITEMS.heartbeats),
    // COMPAT(sidebarRowItemsChecks): migrated in v0.3.0, remove after 2027-08-05.
    checks: z.boolean().optional().catch(undefined),
    // COMPAT(sidebarRowItemsScripts): migrated in v0.3.0, remove after 2027-08-05.
    scripts: z.boolean().optional().catch(undefined),
  })
  .catch(DEFAULT_SIDEBAR_ROW_ITEMS);

type StoredAppSettingsFallback = AppSettings & {
  uiFontSize?: number;
  compactToolCalls?: boolean;
  toolCallDetailLevel?: "overview" | "detailed";
  manageBuiltInDaemon?: boolean;
  releaseChannel?: ReleaseChannel;
  needsWrite: boolean;
};

const DEFAULT_STORED_APP_SETTINGS = {
  ...DEFAULT_CLIENT_SETTINGS,
  terminalAppearance: DEFAULT_CLIENT_SETTINGS.terminalAppearance ?? {},
  needsWrite: false,
} satisfies StoredAppSettingsFallback;

/** True when stored settings are in an older shape that should be saved again. */
function needsSettingsRewrite(stored: {
  contentMaxWidth?: unknown;
  uiBaseFontSize?: number;
  uiFontSize?: number;
  contentFontSize?: number;
  sidebarIconOrderRevision?: number;
  sidebarIconOrder: readonly string[];
}): boolean {
  return (
    stored.contentMaxWidth !== undefined ||
    (stored.uiBaseFontSize === undefined && stored.uiFontSize !== undefined) ||
    stored.contentFontSize === undefined ||
    (stored.sidebarIconOrderRevision === undefined &&
      stored.sidebarIconOrder.indexOf("computers") > 0)
  );
}

const StoredAppSettingsSchema = z
  .looseObject({
    // Amber was removed on 2026-12-10: a saved or synced choice of it opens as Dark.
    theme: z
      .preprocess((value) => (value === "amber" ? "dark" : value), ThemePreferenceSchema)
      .catch(DEFAULT_THEME_PREFERENCE),
    pluginThemeId: z.string().nullable().catch(null),
    pluginThemeSnapshot: pluginThemeSnapshotSchema.nullable().catch(null),
    language: z
      .enum(["system", "ar", "en", "es", "fr", "ja", "ko", "pt-BR", "ru", "uk", "zh-CN"])
      .catch("system"),
    sendBehavior: z.enum(["interrupt", "steer", "queue"]).catch("steer"),
    bangCommands: z.boolean().catch(false),
    serviceUrlBehavior: z.enum(["ask", "in-app", "external"]).catch("ask"),
    terminalScrollbackLines: clampedNumber(
      MIN_TERMINAL_SCROLLBACK_LINES,
      MAX_TERMINAL_SCROLLBACK_LINES,
    ).catch(DEFAULT_TERMINAL_SCROLLBACK_LINES),
    terminalAppearance: TerminalAppearanceSettingsSchema.catch({}),
    uiFontFamily: sanitizedFontFamily().catch(""),
    monoFontFamily: sanitizedFontFamily().catch(""),
    uiBaseFontSize: clampedNumber(MIN_UI_BASE_FONT_SIZE, MAX_UI_BASE_FONT_SIZE)
      .optional()
      .catch(undefined),
    contentFontSize: clampedNumber(MIN_CONTENT_FONT_SIZE, MAX_CONTENT_FONT_SIZE)
      .optional()
      .catch(DEFAULT_CONTENT_FONT_SIZE),
    // COMPAT(uiFontSizeScale): replaced by the literal base size in v0.4, remove after 2027-08-17.
    uiFontSize: clampedNumber(11, 24).optional().catch(undefined),
    codeFontSize: clampedNumber(MIN_CODE_FONT_SIZE, MAX_CODE_FONT_SIZE).catch(
      DEFAULT_CODE_FONT_SIZE,
    ),
    contentWidth: contentWidthPresetSchema
      .or(legacyContentMaxWidthSchema)
      .optional()
      .catch(undefined),
    // COMPAT(contentMaxWidth): preserve the previous numeric preference.
    contentMaxWidth: legacyContentMaxWidthSchema.nullish().catch(undefined),
    syntaxTheme: z.string().refine(isSyntaxThemeId).catch("one"),
    // Simplified is withdrawn for now (2026-11-06): a stored "guided" loads as Full.
    experienceMode: z
      .enum(["guided", "developer", "manager"])
      .catch("developer")
      .transform((mode): "guided" | "developer" | "manager" =>
        mode === "guided" ? "developer" : mode,
      ),
    composerIndicatorMode: z
      .enum(["context-and-usage", "context", "usage"])
      .catch("context-and-usage"),
    composerPillsPosition: z.enum(["bottom", "top"]).catch("bottom"),
    // A type this build does not know is dropped on its own, keeping the rest of the choice.
    composerHiddenPills: z
      .array(z.string())
      .transform((pills) => pills.filter(isHideableComposerPill))
      .catch([]),
    workspaceTitleSource: z.enum(["title", "branch"]).catch("title"),
    sidebarWorkspaceTrailing: z.enum(["diff", "timestamp", "none"]).catch("timestamp"),
    sidebarRowItems: SidebarRowItemsSchema,
    sidebarChecksDisplay: z
      .enum(["iconAndText", "icon", "none"])
      .optional()
      .catch(DEFAULT_SIDEBAR_CHECKS_DISPLAY),
    sidebarPluginRowBadgeItems: z.record(z.string(), z.boolean()).catch({}),
    sidebarNavItems: z.array(z.object({ key: z.string(), visible: z.boolean() })).catch([]),
    sidebarFooterItems: z.array(z.object({ key: z.string(), visible: z.boolean() })).catch([]),
    sidebarIconOrder: z.array(z.string()).catch([]),
    sidebarIconOrderRevision: z.number().optional().catch(undefined),
    sidebarIconsInMore: z.array(z.string()).catch([]),
    usage: UsagePreferencesSchema,
    showThinking: z.boolean().catch(true),
    autoExpandReasoning: z.boolean().catch(false),
    sidebarHaptics: z.boolean().catch(true),
    muteAudioWhileDictating: z.boolean().catch(true),
    remoteDesktopAppRow: z.boolean().nullable().catch(null),
    remoteDesktopOneSurfaceKeyboard: z.boolean().catch(false),
    remoteDesktopPointerAcceleration: z.boolean().catch(false),
    sidebarComputerStats: z.boolean().catch(true),
    remoteDesktopAgentVoice: z.boolean().catch(false),
    sidebarReplyCosts: z.boolean().catch(true),
    botCostHistory: z.boolean().catch(false),
    chatDisplay: z.enum(["full", "collapseToolCalls", "collapseTurns"]).optional().catch("full"),
    // COMPAT(toolCallDetailLevel): replaced by chatDisplay in v0.13, remove after 2027-04-24.
    toolCallDetailLevel: z
      .enum(["overview", "detailed"])
      .or(z.literal("concise").transform(() => "overview" as const))
      .optional()
      .catch(undefined),
    // COMPAT(compactToolCalls): migrated in v0.1.105, remove after 2027-01-12.
    compactToolCalls: z.boolean().optional().catch(undefined),
    chatOutlineEnabled: z.boolean().catch(true),
    promptSuggestionsEnabled: z.boolean().catch(false),
    promptCacheMark: z.boolean().catch(true),
    draftGuessesEnabled: z.boolean().catch(false),
    draftGuessesDelayMs: z
      .number()
      .transform((value) => normalizeDraftPauseDelayMs(value))
      .catch(DEFAULT_DRAFT_PAUSE_DELAY_MS),
    vimKeybindings: z.boolean().catch(false),
    managerTaskModeEnabled: z.boolean().catch(false),
    managerViewEnabled: z.boolean().catch(false),
    compareImplementationsEnabled: z.boolean().catch(false),
    showAccountHandoffMessages: z.boolean().catch(false),
    botEnabled: z.boolean().catch(true),
    agentTelemetryEnabled: z.boolean().catch(false),
    sendShortcut: z.enum(["enter", "mod-enter"]).catch("enter"),
    filePanelAssociations: z.record(z.string(), z.string()).catch({}),
    openInSidePane: z
      .object({
        explorerFiles: z.boolean().catch(false),
        diffs: z.boolean().optional(),
        // COMPAT(diffDestinationPreference): legacy split preferences, remove after 2027-02-26.
        explorerChanges: z.boolean().optional(),
        changesLinks: z.boolean().optional(),
        chatFiles: z.boolean().catch(false),
        diffFiles: z.boolean().catch(false),
        subagents: z.boolean().catch(false),
        // COMPAT(pullRequestOpenLocation): legacy side-pane toggle, remove after 2027-02-26.
        pullRequests: z.boolean().optional(),
      })
      .transform(({ explorerChanges, changesLinks, pullRequests, ...preferences }) => ({
        ...preferences,
        diffs: preferences.diffs ?? explorerChanges ?? changesLinks ?? false,
        legacyPullRequestsInSidePane: pullRequests,
      }))
      .catch({
        ...DEFAULT_OPEN_IN_SIDE_PANE_PREFERENCES,
        legacyPullRequestsInSidePane: undefined,
      }),
    pullRequestOpenLocation: z.enum(["main", "side", "explorer"]).optional(),
    notifications: z
      .unknown()
      .transform((value) => normalizeNotificationPreferences(value))
      .catch(DEFAULT_NOTIFICATION_PREFERENCES),
    // COMPAT(explorerSidebarRouting): replaced by source-specific side-pane preferences in v0.6.
    openSupportingTabsInSidePanel: z.boolean().optional().catch(undefined),
    // COMPAT(rendererDesktopSettings): these fields used to share this renderer-owned key.
    manageBuiltInDaemon: z.boolean().optional().catch(undefined),
    releaseChannel: z.enum(["stable", "beta"]).optional().catch(undefined),
  })
  .transform(({ contentMaxWidth, ...stored }) => {
    const { legacyPullRequestsInSidePane, ...openInSidePane } = stored.openInSidePane;
    const needsWrite = needsSettingsRewrite({ contentMaxWidth, ...stored });
    const sidebarIconOrder =
      stored.sidebarIconOrderRevision === undefined
        ? iconFirst(stored.sidebarIconOrder, "computers")
        : stored.sidebarIconOrder;
    const uiBaseFontSize =
      stored.uiBaseFontSize ??
      (stored.uiFontSize === undefined
        ? DEFAULT_UI_BASE_FONT_SIZE
        : Math.round((FONT_SIZE.base * stored.uiFontSize) / 16));
    const sidebarChecksDisplay =
      stored.sidebarChecksDisplay ??
      (isChecksHiddenByLegacyRowItem(stored.sidebarRowItems)
        ? "none"
        : DEFAULT_SIDEBAR_CHECKS_DISPLAY);
    const groupsToolCalls = stored.toolCallDetailLevel
      ? stored.toolCallDetailLevel === "overview"
      : stored.compactToolCalls === true;
    const chatDisplay = stored.chatDisplay ?? (groupsToolCalls ? "collapseToolCalls" : "full");
    return {
      ...stored,
      sidebarIconOrder,
      sidebarIconOrderRevision: 1,
      contentWidth: stored.contentWidth ?? contentMaxWidth ?? "default",
      openInSidePane,
      pullRequestOpenLocation:
        stored.pullRequestOpenLocation ?? (legacyPullRequestsInSidePane ? "side" : "explorer"),
      uiBaseFontSize,
      contentFontSize: stored.contentFontSize ?? uiBaseFontSize,
      sidebarChecksDisplay,
      sidebarRowItems: {
        ...stored.sidebarRowItems,
        services:
          stored.sidebarRowItems.services ??
          (stored.sidebarRowItems.scripts === false ? false : DEFAULT_SIDEBAR_ROW_ITEMS.services),
      },
      chatDisplay,
      needsWrite,
    };
  })
  .catch(DEFAULT_STORED_APP_SETTINGS);

type StoredAppSettings = z.output<typeof StoredAppSettingsSchema>;
export type PersistedAppSettings = Omit<StoredAppSettings, "needsWrite">;

export interface KeyValueStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export interface DesktopSettingsBridge {
  isElectron(): boolean;
  loadDesktopSettings(): Promise<DesktopSettings>;
  migrateLegacyDesktopSettings(input: {
    manageBuiltInDaemon?: boolean;
    releaseChannel?: ReleaseChannel;
  }): Promise<void>;
}

export interface SettingsDeps {
  storage: KeyValueStorage;
  desktop: DesktopSettingsBridge;
}

const pendingMutationsByClient = new WeakMap<QueryClient, Promise<void>>();

/**
 * Runs settings saves and resets one at a time per `QueryClient`. Two that started before the
 * first read finished would otherwise merge into the same stored value and drop one change.
 */
function enqueueSettingsMutation(
  queryClient: QueryClient,
  operation: () => Promise<void>,
): Promise<void> {
  const previous = pendingMutationsByClient.get(queryClient) ?? Promise.resolve();
  const next = previous.then(operation, operation);
  pendingMutationsByClient.set(queryClient, next);
  return next;
}

function replaceAppSettingsCache(queryClient: QueryClient, next: AppSettings): void {
  // A read still in flight must not put the older value back over this one.
  if (queryClient.isFetching({ queryKey: APP_SETTINGS_QUERY_KEY }) > 0) {
    void queryClient.cancelQueries({ queryKey: APP_SETTINGS_QUERY_KEY });
  }
  queryClient.setQueryData<AppSettings>(APP_SETTINGS_QUERY_KEY, next);
}

export function saveAppSettings(input: {
  queryClient: QueryClient;
  updates: AppSettingsUpdate;
  deps: SettingsDeps;
}): Promise<void> {
  return enqueueSettingsMutation(input.queryClient, async () => {
    const storedCurrent =
      input.queryClient.getQueryData<AppSettings>(APP_SETTINGS_QUERY_KEY) ??
      (await loadAppSettingsFromStorage(input.deps));
    const current = normalizeAppSettings(storedCurrent);
    const updates = typeof input.updates === "function" ? input.updates(current) : input.updates;
    const merged = { ...current, ...updates };
    const next =
      merged.theme === PLUGIN_THEME_PREFERENCE ? merged : { ...merged, pluginThemeSnapshot: null };
    replaceAppSettingsCache(input.queryClient, next);
    await writeAppSettings(
      input.deps.storage,
      (await readSettingsObject(input.deps.storage, APP_SETTINGS_KEY)) ??
        StoredAppSettingsSchema.parse({}),
      next,
    );
  });
}

export function resetAppSettings(input: {
  queryClient: QueryClient;
  deps: SettingsDeps;
}): Promise<void> {
  return enqueueSettingsMutation(input.queryClient, async () => {
    const next = { ...DEFAULT_CLIENT_SETTINGS };
    replaceAppSettingsCache(input.queryClient, next);
    await input.deps.storage.setItem(APP_SETTINGS_KEY, JSON.stringify(next));
  });
}

export async function loadAppSettingsFromStorage(deps: SettingsDeps): Promise<AppSettings> {
  try {
    const read = await readAppSettings(deps);
    if (read.needsWrite) {
      await writeAppSettings(deps.storage, read.stored, read.settings);
    }
    const { needsWrite: _needsWrite, ...stored } = read.stored;
    return await migrateAppSettings(read.settings, deps.storage, stored, {
      native: usesMobileContentFontMigration,
    });
  } catch (error) {
    console.error("[AppSettings] Failed to load settings:", error);
    throw error;
  }
}

/**
 * Reads whichever of the settings blobs exists, without migrating. `needsWrite` covers the reads
 * that produce settings the stored blob does not already spell out.
 */
async function readAppSettings(
  deps: SettingsDeps,
): Promise<{ settings: AppSettings; needsWrite: boolean; stored: StoredAppSettings }> {
  const stored = await readSettingsObject(deps.storage, APP_SETTINGS_KEY);
  if (stored) {
    return {
      settings: normalizeAppSettings(stored),
      // COMPAT(uiFontSizeScale): persist the converted base size, remove after 2027-08-17.
      needsWrite: stored.needsWrite,
      stored,
    };
  }

  const legacyStored = await readSettingsObject(deps.storage, LEGACY_SETTINGS_KEY);
  if (legacyStored) {
    return {
      settings: {
        ...DEFAULT_CLIENT_SETTINGS,
        ...pickAppSettingsFromLegacy(legacyStored),
      } satisfies AppSettings,
      needsWrite: true,
      stored: legacyStored,
    };
  }

  const defaultStored = StoredAppSettingsSchema.parse({});
  return { settings: DEFAULT_CLIENT_SETTINGS, needsWrite: true, stored: defaultStored };
}

export async function loadSettingsFromStorage(deps: SettingsDeps): Promise<Settings> {
  const legacyDesktopSettings = deps.desktop.isElectron()
    ? await loadLegacyDesktopSettingsFromStorage(deps.storage)
    : null;
  const appSettings = await loadAppSettingsFromStorage(deps);

  if (!deps.desktop.isElectron()) {
    return {
      ...DEFAULT_APP_SETTINGS,
      ...appSettings,
    };
  }

  if (legacyDesktopSettings) {
    await deps.desktop.migrateLegacyDesktopSettings(legacyDesktopSettings);
  }

  const desktopSettings = await deps.desktop.loadDesktopSettings();
  return {
    ...DEFAULT_APP_SETTINGS,
    ...appSettings,
    manageBuiltInDaemon: desktopSettings.daemon.manageBuiltInDaemon,
    releaseChannel: desktopSettings.releaseChannel,
  };
}

export function normalizeAppSettings(value: unknown): AppSettings {
  const {
    needsWrite: _needsWrite,
    manageBuiltInDaemon: _manageBuiltInDaemon,
    releaseChannel: _releaseChannel,
    compactToolCalls: _compactToolCalls,
    toolCallDetailLevel: _toolCallDetailLevel,
    uiFontSize: _uiFontSize,
    ...settings
  } = StoredAppSettingsSchema.parse(value);
  return settings;
}

function pickAppSettingsFromLegacy(legacy: StoredAppSettings): AppSettings {
  const settings = normalizeAppSettings(legacy);
  return {
    ...settings,
    // The legacy key rendered content on the interface ramp. Freeze that
    // rendered value into the new independent preference during migration.
    contentFontSize: legacy.uiBaseFontSize,
  };
}

export function parseTerminalScrollbackLines(value: unknown): number | null {
  let numericValue = NaN;
  if (typeof value === "number") {
    numericValue = value;
  } else if (typeof value === "string" && value.trim().length > 0) {
    numericValue = Number(value);
  }
  if (!Number.isFinite(numericValue)) {
    return null;
  }
  return Math.min(
    MAX_TERMINAL_SCROLLBACK_LINES,
    Math.max(MIN_TERMINAL_SCROLLBACK_LINES, Math.floor(numericValue)),
  );
}

export function resolveContentMaxWidth({
  contentWidth,
}: Pick<AppSettings, "contentWidth">): number | undefined {
  switch (contentWidth) {
    case "default":
      return DEFAULT_CONTENT_MAX_WIDTH;
    case "wide":
      return WIDE_CONTENT_MAX_WIDTH;
    case "full":
      return undefined;
    default:
      return contentWidth;
  }
}

export function parseClampedFontSize(
  value: unknown,
  bounds: { min: number; max: number },
): number | null {
  let numericValue = NaN;
  if (typeof value === "number") {
    numericValue = value;
  } else if (typeof value === "string" && value.trim().length > 0) {
    numericValue = Number(value);
  }
  if (!Number.isFinite(numericValue)) {
    return null;
  }
  return Math.min(bounds.max, Math.max(bounds.min, Math.floor(numericValue)));
}

export function sanitizeFontFamily(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return ""; // explicit empty = default
  }
  if (trimmed.length > MAX_FONT_FAMILY_LENGTH) {
    return null;
  }
  if (/[;{}<>]/.test(trimmed)) {
    return null; // would break the web CSS font-family declaration
  }
  if ([...trimmed].some((char) => char.charCodeAt(0) <= 0x1f)) {
    return null; // control chars would corrupt the font-family string
  }
  // Unistyles serializes theme values into one shared stylesheet. An unfinished
  // string, escape, comment, or block consumes the declarations that follow.
  let quote: string | null = null;
  let escaped = false;
  for (const char of trimmed) {
    if (escaped) {
      escaped = false;
    } else if (char === "\\") {
      escaped = true;
    } else if (quote !== null) {
      if (char === quote) quote = null;
    } else if (char === "'" || char === '"') {
      quote = char;
    } else if (/[()[\]/*]/.test(char)) {
      return null;
    }
  }
  return quote === null && !escaped ? trimmed : null;
}

async function loadLegacyDesktopSettingsFromStorage(storage: KeyValueStorage): Promise<{
  manageBuiltInDaemon?: boolean;
  releaseChannel?: ReleaseChannel;
} | null> {
  const stored = await loadRendererSettingsPayload(storage);
  if (!stored) {
    return null;
  }

  const result: {
    manageBuiltInDaemon?: boolean;
    releaseChannel?: ReleaseChannel;
  } = {};

  if (stored.manageBuiltInDaemon !== undefined) {
    result.manageBuiltInDaemon = stored.manageBuiltInDaemon;
  }
  if (stored.releaseChannel !== undefined) {
    result.releaseChannel = stored.releaseChannel;
  }

  return Object.keys(result).length > 0 ? result : null;
}

async function loadRendererSettingsPayload(
  storage: KeyValueStorage,
): Promise<StoredAppSettings | null> {
  const current = await readSettingsObject(storage, APP_SETTINGS_KEY);
  if (current) {
    return current;
  }

  return readSettingsObject(storage, LEGACY_SETTINGS_KEY);
}

async function readSettingsObject(
  storage: KeyValueStorage,
  key: string,
): Promise<StoredAppSettings | null> {
  const raw = await storage.getItem(key);
  if (raw === null) {
    return null;
  }

  let decoded: unknown;
  try {
    decoded = JSON.parse(raw);
  } catch {
    console.warn(`[AppSettings] Removing corrupt ${key}: invalid JSON.`);
    await storage.removeItem(key);
    return null;
  }
  return StoredAppSettingsSchema.parse(decoded);
}

async function writeAppSettings(
  storage: KeyValueStorage,
  stored: StoredAppSettings,
  settings: AppSettings,
): Promise<void> {
  const { needsWrite: _needsWrite, ...persistedStored } = stored;
  const storedSidebarRowItems = persistedStored.sidebarRowItems;
  await storage.setItem(
    APP_SETTINGS_KEY,
    JSON.stringify({
      ...persistedStored,
      ...settings,
      sidebarRowItems: { ...storedSidebarRowItems, ...settings.sidebarRowItems },
    }),
  );
}
