import type { HostSectionSlug, SettingsSectionSlug } from "@/utils/host-routes";
import type { SettingsSearchResultIcon } from "./settings-search";

/** Open location rows render on desktop only, so native search leaves them out. */
const OPEN_LOCATION_ROW_KEYS = [
  "settings.layout.openInSidePane.title",
  "settings.layout.openInSidePane.sources.explorerFiles.label",
  "settings.layout.openInSidePane.sources.diffs.label",
  "settings.layout.openInSidePane.sources.chatFiles.label",
  "settings.layout.openInSidePane.sources.diffFiles.label",
  "settings.layout.openInSidePane.sources.subagents.label",
  "settings.layout.openInSidePane.sources.pullRequests.label",
] as const;

/** General's "This computer's app" rows, which only the desktop app renders. */
export const DESKTOP_APP_ROW_KEYS = [
  "settings.hostSections.startup.label",
  "desktopBackground.keepRunning.label",
  "desktopBackground.keepAwakeWhileAgents.label",
  "desktopBackground.shortcut.label",
] as const;

export const COMMAND_LINE_ROW_KEYS = [
  "settings.integrations.commandLine.title",
  "settings.integrations.docs.cli",
] as const;

export const DESKTOP_BROWSER_ROW_KEYS = [
  "settings.general.serviceUrls.label",
  "settings.general.serviceUrls.description",
  "settings.general.browserData.profilesTitle",
  "settings.general.browserData.siteData",
  "settings.general.browserData.clear",
] as const;

/**
 * Search metadata for Settings rows and descriptions. This is not a row
 * registry: it renders nothing and owns no behavior. It lists the English i18n
 * keys a user is likely to search by, so the sidebar search can match row copy
 * ("font", "scrollback", "microphone") that the section label does not name.
 * A match is revealed by focusing the visible control whose label is the row's
 * text, so no per-row anchors are needed.
 *
 * Add a key here when a new row should be findable. `settings-search-index.test`
 * asserts every listed key exists in the English resource, so a stale key fails
 * the suite. Rows not listed still render; they are only missing from search.
 */
export const APP_SECTION_ROW_KEYS: Partial<Record<SettingsSectionSlug, readonly string[]>> = {
  general: [
    "settings.general.language.label",
    ...DESKTOP_APP_ROW_KEYS,

    "settings.general.setup.label",
    "settings.general.sidebarHaptics.label",
    "settings.general.sidebarHaptics.description",
    "settings.general.syncSection",
    ...COMMAND_LINE_ROW_KEYS,
  ],
  watch: [
    "watchCompanion.status.paired",
    "watchCompanion.status.installed",
    "watchCompanion.capabilities.title",
    "watchCompanion.runtime.title",
    "watchCompanion.log.title",
  ],
  "shared-chats": ["sharedChat.sectionTitle", "sharedChat.empty", "sharedChat.joinOption"],
  chat: [
    "settings.files.title",
    "settings.general.defaultSend.label",
    ...OPEN_LOCATION_ROW_KEYS,
    ...DESKTOP_BROWSER_ROW_KEYS,
    "settings.editor.vimKeybindings",
    "settings.editor.vimHint",
    "settings.appearance.detailLevel.title",
    "settings.general.showThinking.label",
    "settings.general.autoExpandReasoning.label",
    "settings.general.chatDisplay.label",
    "settings.appearance.chatOutline.title",
    "replySpeed.setting",
    "settings.general.terminalScrollback.label",
  ],
  appearance: [
    "settings.appearance.theme.title",
    "generativeUiCards.title",
    "settings.appearance.composerIndicator.title",
    "settings.appearance.layout.contentWidth",
    "settings.appearance.fonts.interfaceFont",
    "settings.appearance.fonts.title",
    "settings.appearance.fonts.interfaceSize",
    "settings.appearance.fonts.contentSize",
    "settings.appearance.fonts.codeFont",
    "settings.appearance.fonts.codeSize",
    "settings.appearance.syntax.highlightTheme",
  ],
  sidebar: [
    "settings.sections.sidebar",
    "builtInTools.section",
    "builtInTools.computer.title",
    "builtInTools.replyCosts.title",
    "builtInTools.gitHistory.title",
  ],
  shortcuts: ["settings.shortcuts.dialogTitle"],
  notifications: [
    "settings.permissions.microphone",
    "settings.notifications.permission",
    "settings.notifications.mode.title",
    "settings.notifications.mode.mine.label",
    "settings.notifications.mode.all.label",
    "settings.notifications.mode.off.label",
    "settings.notifications.digest.title",
    "settings.notifications.digest.enabled.label",
    "settings.notifications.events.agentPermission.label",
    "settings.notifications.events.agentError.label",
    "settings.notifications.events.agentFinished.label",
    "settings.notifications.events.terminalNeedsInput.label",
    "settings.notifications.events.terminalFinished.label",
    "settings.notifications.plugins.enabled.label",
    "settings.notifications.plugins.empty",
    "settings.notifications.playSound",
    "settings.notifications.test",
  ],
  about: [
    "settings.about.appVersion",
    "settings.about.connectedHosts",
    "settings.about.updates.label",
    "changelog.title",
    "settings.diagnostics.testAudio",
    "settings.diagnostics.errorHistory.rowTitle",
    "settings.diagnostics.errorHistory.rowHint",
  ],
  "amble-cloud": [
    "ambleCloud.instances",
    "ambleCloud.subscription",
    "ambleCloud.byoc.title",
    "ambleCloud.byoc.stepInstall",
    "ambleCloud.byoc.stepStart",
    "ambleCloud.byoc.stepApprove",
    "ambleCloud.byoc.stepConnect",
  ],
};

/**
 * Optional search-result presentation for an indexed row: the leading glyph and
 * the trailing breadcrumb crumb. `pathKey` points at an i18n key for the crumb,
 * so the row reads e.g. "This device > Appearance > Typography".
 */
export interface SettingsSearchRowMeta {
  icon?: SettingsSearchResultIcon;
  pathKey?: string;
}

export const APP_SECTION_ROW_META: Partial<
  Record<SettingsSectionSlug, Readonly<Record<string, SettingsSearchRowMeta>>>
> = {
  appearance: {
    "settings.appearance.fonts.interfaceFont": {
      icon: "text",
      pathKey: "settings.search.paths.typography",
    },
    "settings.appearance.fonts.interfaceSize": {
      icon: "text",
      pathKey: "settings.search.paths.typography",
    },
    "settings.appearance.fonts.contentSize": {
      icon: "text",
      pathKey: "settings.search.paths.typography",
    },
    "settings.appearance.fonts.codeFont": {
      icon: "code",
      pathKey: "settings.search.paths.advancedTypography",
    },
    "settings.appearance.fonts.codeSize": {
      icon: "code",
      pathKey: "settings.search.paths.advancedTypography",
    },
    "settings.appearance.syntax.highlightTheme": {
      icon: "code",
      pathKey: "settings.search.paths.advancedTypography",
    },
  },
};

/**
 * Row keys that do not render on native, using the same gate as the renderer
 * (`showInterfaceFontFamilyRow = !isNative`). Excluded from native search so a
 * result never points at a row that cannot mount.
 */
export const APP_SECTION_ROW_KEYS_NATIVE_EXCLUDED: Partial<
  Record<SettingsSectionSlug, readonly string[]>
> = {
  appearance: ["settings.appearance.fonts.interfaceFont"],
  general: ["settings.general.setup.label"],
  chat: OPEN_LOCATION_ROW_KEYS,
};

export const HOST_SECTION_ROW_KEYS: Partial<Record<HostSectionSlug, readonly string[]>> = {
  integrations: [
    "serviceConnections.title",
    "serviceConnections.searchPlaceholder",
    "serviceConnections.sections.chatApps",
    "serviceConnections.capabilities.mail",
    "serviceConnections.capabilities.calendar",
    "serviceConnections.capabilities.files",
    "serviceConnections.capabilities.tasks",
    "serviceConnections.capabilities.contacts",
    "serviceConnections.capabilities.notes",
    "serviceConnections.capabilities.sites",
    "settings.integrations.slack.description",
    "settings.integrations.teams.description",
    "settings.integrations.discord.description",
    "settings.integrations.linear.description",
    "settings.integrations.github.description",
    "settings.integrations.notion.description",
  ],
  daemon: ["settings.host.daemon.restart.title", "settings.host.wake.title"],
  permissions: [
    "dangerousCommands.title",
    "settings.hostSections.lockedHost.label",
    "settings.hostSections.webAccess.label",
    "browserAgentAccess.label",
    "settings.host.wake.allow",
    "settings.host.wake.setup",
    "builtInTools.codeSafety.title",
    "toolApprovalRules.title",
    "agentProtections.title",
    "settings.ambleTools.computerUse.label",
    "settings.ambleTools.computerUse.allowlistLabel",
    "agentRemoteDesktopSetting.label",
  ],
  workspaces: [
    "settings.host.workspaces.archiveAfterMerge.label",
    "worktreeDirectory.title",
    "worktreeRetention.title",
    "worktreeRetention.autoCleanup.title",
    "worktreeRetention.keepCount.title",
    "worktreeRetention.list.title",
    "settings.metadataGeneration.title",
    "settings.metadataGeneration.selection",
  ],
  projects: [
    "settings.projects",
    "settings.project.scripts.title",
    "settings.project.worktree.title",
  ],
  performance: [
    "settings.host.agents.resumeOnStartup.title",
    "settings.host.agents.idleRuntimeCleanup.title",
    "agentLimit.title",
  ],
  devices: ["settings.sections.pairDevice", "workOnThisComputer.title"],
  ai: ["settings.aiAgents.title", "settings.aiAgents.tabs.connections"],
  bots: [
    "botCostHistory.settingTitle",
    "botsSettings.activity",
    "botsSettings.botConnections",
    "botsSettings.computer",
    "botsComputerPane.settings.takeoverTitle",
    "botsSettings.eachBot",
    "botsSettings.defaults",
  ],
  skills: ["settings.host.skills.sectionTitle"],
  // Tools & prompts, in page order: instructions, the Amble tools switch and sandboxed tools.
  tools: [
    "settings.host.tools.instructionsTitle",
    "settings.host.tools.toolsTitle",
    "sandboxTools.title",
  ],
  // The MCP tab, in page order: the MCP Server, its URLs, access and setup guides, then the saved
  // MCP tools.
  mcp: [
    "mcpServer.server.enable",
    "mcpServer.urls.section",
    "mcpServer.urls.tunnel",
    "mcpServer.urls.customUrl",
    "mcpServer.auth.section",
    "mcpServer.auth.bearerTokens",
    "mcpServer.auth.oauth",
    "mcpServer.guides.connect",
    "settings.aiAgents.tools.title",
    "settings.aiAgents.tools.add",
    "settings.aiAgents.tools.pasteAConfig",
  ],
  providers: [
    "settings.providers.title",
    "settings.aiAgents.agentSoftware.yourAgents",
    "settings.aiAgents.agentSoftware.browseCatalog",
    "settings.hostSections.providerUpdates.label",
  ],
  usage: ["settings.hostSections.usage", "builtInTools.replyCosts.limitTitle"],
  terminals: ["settings.hostSections.terminals"],
  containers: [
    "settings.containers.create.title",
    "settings.containers.form.image",
    "settings.containers.form.ttl",
  ],
  plugins: [
    "settings.plugins.title",
    "settings.plugins.types.tool",
    "settings.plugins.types.interface",
    "settings.plugins.discover.title",
  ],
  addons: ["settings.hostSections.addons"],
  "remote-desktop": ["settings.hostSections.remoteDesktop"],
  voice: [
    "settings.voice.modeLabel",
    "settings.voice.dictation.title",
    "settings.voice.testAudio",
    "talkControl.title",
  ],
};
