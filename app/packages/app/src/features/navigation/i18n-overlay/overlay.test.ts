import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { i18n } from "@/i18n/i18next";
import { botSettingsSentenceResources } from "@/i18n/resources/bot-settings-sentences";
import { en as ambleEn } from "@/i18n/resources/en";
import { es as ambleEs } from "@/i18n/resources/es";
import { sharedInventoryEnglish } from "@/i18n/resources/shared-inventory";
import { en } from "./locales/en";
import { es, esDelta } from "./locales/es";
import { mergeResources } from "./merge";

// sha256 of the key-sorted bundle i18next served before the overlay existed (Amble strings inline
// in the base locale files). The overlay must reproduce it exactly, apart from the base keys the
// old snapshot was missing; those are removed below before hashing. The hashes were re-pinned on
// 2026-11-25 after a base string fill, the computer-settings text change and the
// removal of the external remote-desktop gateway wording.
//
// Re-pinned 2026-11-26 (v0.2.2 candidate) after auditing `git diff 3848c24428..HEAD` for the
// locale files and overlay locales: every removal was intended (labels deleted with the removed provider and the
// provider, the retired hosted-model notices reworded, `notesHint` clarified, the bundled-locale
// reader replaced by the on-demand web module) and every addition belongs to a merged Amble
// feature. No Amble product naming or existing translation was lost, so the new served bundle is
// the reviewed baseline. The newer-namespace exclusions below still keep added feature strings out
// of the comparison.
//
// Re-pinned again after the `amble/v022-ui-cleanup` merge: that branch restructured the
// `botsHermes` group into `botCheckpoints`/`botCurator`/`botImport` (all now excluded), turned the
// English-environment `setBy` text into a plain-language line, translated the Settings "Sync"
// heading and added the `botsActions`/`scheduleRunOn` namespaces (excluded). Every changed string
// is the reviewed UI cleanup; no Amble naming or older translation was removed.
//
// Re-pinned 2026-11-26 (v0.2.2 release line) after comparing the served bundles key by key with
// `ebb8c94a80`, whose rebuilt bundles reproduced all ten previous hashes. Outside the excluded
// paths, the only removal is the unused `onboarding.setup.steps.phone.tailscale.title`. The only
// changed strings are base wording (settings group, notification mode, skills and
// pairing text, plus es/fr/pt-BR onboarding translations) and the Take control sentence in the
// remote desktop help article. Additions are base keys, public links, Apple Watch and Bots
// strings, and in uk the Ukrainian strings that were missing for them.
//
// Re-pinned 2026-11-27 for ar, es, fr, ja, ko, pt-BR, ru, uk and zh-CN after text-only changes: the
// notification mode `mine`/`all` descriptions no longer promise alerts when prompts finish (now
// off by default) and point to the event choices, matching English; es/ru remote desktop help now
// says the viewer takes control when allowed, matching English. No key was added or removed.
// Re-pinned 2026-12-04 for the 0.2.4 release tree (`2001ec63`): Paseo 0.19.0-beta.1's base
// catalogs add the queue, devices, browser-profile, script-tunnel and plugin-scorecard strings,
// and Amble's overlay carries the matching translations. Each locale had also accrued stale
// duplicates the release no longer serves from the overlay (composer.attachments
// editQueuedMessage/sendQueuedMessageNow now come from workspace-chrome; pairing.direct.advanced
// and workspace.scripts chooseUrl/routes no longer have a caller), so those were dropped and
// every locale now has the same key set as English.
// Re-pinned 2026-12-05 after removing the last Bot/Bot wording from the ja and zh-CN help
// categories (both now say Bots) and adding the Files-tab office, Apple, spreadsheet and e-book
// reader labels. Those four new leaves are excluded below as newer Amble keys. The en and other
// locale pins also refreshed the drift that was already present on origin/main; the served text
// differs only by the reviewed additions and the two category labels above.
// Re-pinned 2026-12-06 on the merged 0.2.4 tree for en, ja and zh-CN: the served text now also
// carries the computer-control, Bots and help-center wording from the confinement and known-issue
// areas, on top of the reviewed changes above. Every other locale kept its pin.
// Re-pinned 2026-12-07 for all ten locales after comparing the served bundles key by key with
// main. Every locale removes the same 60 strings (the curated skill marketplace, Workspace tools,
// failure responsibility and preview feedback screens) and adds the same 29 (search inside file
// contents and multi-file selection). No remaining string changed.
// Re-pinned after restoring workspace.menu.workspaceTools and workspace.tools in all ten locales.
// Re-pinned 2026-12-09 on the 0.2.5 integration tree after comparing the served bundles key by key
// with the previous pin (every locale matched it exactly). The only differences outside the
// excluded additions below are reviewed wording: the service-URL setting now says "Open link"
// and covers links that open a new window, the access-token error names what will not work, the
// Play and App Store tool hints were reworded, and the tool-finished message is shorter. The
// one removal, serviceConnections.hints.remoteSignIn, moved to serviceConnections.remoteSignIn.
// Re-pinned 2026-12-09 (recorded decision, not a waiver): en changed because chatHistory.open now reads
// "Open chat history attachment" (lengthened on purpose with the e2e green-up). The setup-row rewording
// from #114 was reverted in every base locale, so fr and the others keep their earlier pins.
// Re-pinned 2026-12-10 for the removed "Choose app" step of conversation import (owner request):
// only that step's strings changed.
// Re-pinned for the Quick Access bar strings (2026-12-10).
// English re-pinned 2026-12-12 for one intended change: the Quick Access row reads "New" again, not
// "New Chat". Restoring the old words reproduces the previous hash exactly.
// Re-pinned 2026-12-12 for all ten locales: Compact now was removed from the context window
// details (owner request). Only the seven control strings of that button were deleted.
// Re-pinned 2026-12-13 for every locale but uk: the New workspace screen heading says "New workspace"
// again instead of "New" (owner request). Only newWorkspace.title changed.
// Re-pinned 2026-12-14 for all ten locales on the second 0.2.6 integration branch, after comparing
// the served bundles key by key with the previous pin (6f4f8a58c, which reproduced every hash).
// Additions belong to the merged feature branches. Removals are the old Bots layout setting and the
// Quick Access account label (renamed to Account). The only changed strings are the numbered bring
// your own cloud steps, product help messages without raw error codes, and the sidebar footer
// description (en, uk) now that Add project lives in the Projects header.
// Re-pinned 2026-12-15 on the second 0.2.6 integration branch after the last merges: en changed for two
// intended messages (a missing file and an unavailable artifact no longer show a raw error code or
// connection advice) and ru for the artifact one; every other change is a newly added feature group,
// excluded above.
// Hashes unchanged on the second 0.2.6 integration branch: the new attachment reader messages and the
// two new messages (a remote account needing host management, a parent agent on another computer) are
// added feature strings present in all ten locales, so they are excluded below.
// Re-pinned 2026-12-15 for all ten locales after the late Devices, Remote Desktop and memory merges,
// compared key by key with the previous pins (which the earlier head reproduced). Outside the
// excluded groups: the Previews label was added to the workspace header actions and the old
// workspaceChrome.chrome.managePreviews label was removed, the five Agent notes switch hints now say
// they cover regular chats only, and uk gained errors.unableToSave. Nothing else changed.
// Re-pinned 2026-12-15 for all ten locales on the merged tree (the second 0.2.6 integration branch plus
// the failure-responsibility removal, the Bot model following the computer and the simplified Bots
// footer), compared key by key with the previous pins (which the earlier head, 14b354a64, reproduced).
// Outside the excluded groups the only change is the removal of workspaceChrome.chrome.failureResponsibility
// and workspaceChrome.chrome.failureResponsibilityFor in every locale. No key was added or reworded: the
// Bot model and Bots footer changes touch only the Bots kit catalogs, which are not part of this bundle.
// Re-pinned 2026-12-15 for all ten locales after the Related tooling Open rows were removed from
// Tools & prompts, compared key by key with the previous pins (which the parent tree, 0a706094f,
// reproduced). Outside the excluded groups the only change is the removal of settings.ambleTools.open
// and settings.ambleTools.relatedSettings in every locale and settings.hostSections.skills in every
// locale. No key was added or reworded.
// Re-pinned 2026-12-15 for all ten locales after the Shared apps sidebar entry was renamed to
// Shared Content, compared key by key with the previous pins (which the parent tree, c60606127,
// reproduced). The only change is the value of sidebar.sections.sharedApps in every locale. No key
// was added or removed.
// Re-pinned 2026-12-15 for uk only: the stray top-level errors.unableToSave was removed (English and the
// other locales dropped it; the password sheet uses common.errors.unableToSave). The parent tree
// reproduced the previous uk pin, and the removed key is the only difference.
// Re-pinned 2026-12-16 on the merged 0.2.6 tree for all ten locales, compared key by key with
// 2e36098d4 (which reproduced the previous pins). No key was removed; the same 146 keys were added
// in every locale (appearance background, built-in tools, failed reply, side chat, recent prompts,
// agent limit, chat export and watch connection), all translated. The only changed string is
// settings.project.scripts.serviceHint, which now names $AMBLE_PORT.
// Re-pinned 2026-12-16 for all ten locales: the Browser row was removed from Bot settings (owner
// request), which deleted its four strings in every locale. No other string changed.
// Re-pinned 2026-12-17 for all ten locales: the Help & support guides were rewritten for 0.2.6. Only
// helpCenter strings changed.
// Re-pinned 2026-12-19 on the merged 0.2.7 tree after the post-2026-12-17 merges: new Amble groups
// promptSuggestions, restartRecovery and turnWorkLog, queue retry waits, the low-disk worktree guard,
// device permission choices, OpenRouter routing, tool filters and the MCP launch diff (all excluded
// above), plus the reviewed updates wording in settings.about.autoUpdate.descriptions.automatic
// ("Check, download, and install updates automatically"). No other existing string changed.
// Re-pinned 2026-12-19 after merging origin/main into the 0.2.7 branch: origin/main removed
// appBackground.deviceOnly ("This device only") from all ten locales with the appearance hint
// removal (also removed from the navigation/app-background section). Only that key changed.
// Re-pinned 2026-12-19 for all ten locales: the voice message strings went with the second composer
// microphone (owner request), and browserPressGuard gained its two Bypass/Full Access strings.
// Re-pinned 2026-12-21 for all ten locales, compared key by key with 48c99a131 (which reproduced the
// previous pins). The new groups mcpServer, simulators and tunnels are excluded below. The reviewed
// differences left are the removed "Open Bot settings" row (botsSettings.openBotSettings and its
// hint), settings.integrations.github.tokenHint now saying how to let Bots write to issues, and the
// Russian and Arabic plural forms for the label removal and project selection counts.
// Re-pinned 2026-12-21 for all ten locales: the button and hint on an expired connection now say
// "Sign in again" (serviceConnections.actions.reconnect and serviceConnections.hints.needsReauth).
// No other string changed.
// Re-pinned 2026-12-23 for all ten locales: the automatic provider updates hint was reworded when
// the choice moved under AI & agents (#692). No other string changed.
// Re-pinned 2026-12-23 for all ten locales after the Paseo 0.22.3 port (#687). Reviewed changes: the
// upstream catalogs' reworded and added strings now show; the zh-CN and ko overlay kept 445 copies
// of the old upstream wording that hid the improved upstream translation (removed, so the upstream
// text shows); ru, ar and uk gained their plural forms (_zero/_one/_two/_few/_many) for the counted
// labels. No Amble product naming was removed.
// uk re-pinned again 2026-12-23: the 196 Ukrainian strings the catalog was missing were added.
// zh-CN re-pinned 2026-12-23: the 1,701 Chinese strings the catalog was missing or wrote with generic terms were translated, and a few skill, sub-agent and stash messages were reworded.
// zh-CN re-pinned 2026-12-24: the 1,701 missing or generic-term Chinese strings were translated (#790).
// Re-pinned 2026-12-25 for all ten locales after comparing the served strings key by key with
// main: 0.2.9 adds the phone remote desktop viewer, shared chat popover, computer control of Amble
// and short tool approval strings, renames the Bot ball strings to orb strings, rewords the shared
// content help article and titles, and drops the two shared chat guest page strings. No other
// Amble naming or older translation changed.
// Re-pinned again the same day after the 0.2.9 translations: the only served changes are the
// translated strings for keys that showed in English, the orchestrator wording that now means the
// agent in use, and the matching shared content help article.
// Re-pinned after the Orchestrate picker was removed: its label key is gone and the two
// cross-host messages that named it changed, in all ten locales. Nothing else differs.
// Re-pinned 2026-12-26 for all ten locales: the agent protection rules are off by default and say so,
// the plugin switch names third-party plugins, plugins gain a connected-accounts permission, and the
// English-only "set by an environment variable" override gives way to the base string that names it.
// Re-pinned 2026-12-26 for all ten locales: the two connector labels for the vendor guide and the tool
// list give way to the agent tools dialog strings, and local speech gains its verified-copy
// replacement text, and the Bot computer gains its browser access and "not open here" strings.
// Re-pinned 2026-12-26 for all ten locales after comparing the served bundles key by key with
// 9963f880f (which reproduced every previous hash). Review result and Dependency alerts were
// removed, the agent notes title and the Bot learning hint were reworded, and en and uk reworded
// the pull request repair help. The new chatApps and connectionLists groups are excluded below.
// Re-pinned for #884 after comparing all served catalogs with its release parent.
// In every locale only computerUseAmble.botsHint changed and the unused modeLabel, modeAllowed
// and modeAllowedHint keys were removed with the unprompted control mode. No exclusion changed.
// Re-pinned on 2026-12-27: the History page was removed and Bots settings reworded some lines.
// Re-pinned for 0.2.9: the Help answer about Subagent replies now names Always steer.// Re-pinned for the late 0.2.9 changes after comparing all served catalogs key by key with
// 3040fae6b: nothing was removed, and in every locale only the two font hints and the three
// Proactive Bots placeholders changed. New strings are excluded below.
// Re-pinned 2026-12-30 for 0.2.10: only the unused skill-library Hermes requirement note
// was removed. Restoring that leaf alone reproduces every previous locale hash.
// Re-pinned 2026-12-31 for all ten locales on the 0.2.10 release tree, compared key by key with
// main. The only removals are the Generative UI strings, the retired "Needs Hermes Agent" hint,
// settingsTabs.openPermissions and the old label of the active-device notification setting. The
// nine changed strings are reviewed wording of merged features; no translation was lost.
// Re-pinned 2026-12-31: error codes were removed from six invitation and shared-app sentences in
// phoneAudit, in all ten locales. No other served string changed.
// Re-pinned 2026-12-31: the trigger chooser subtitle was shortened to one sentence in all ten locales.
// Re-pinned 2026-12-31 after comparing all served catalogs key by key with 7d2bb1503d, which
// reproduced every previous pin. Only the Daemon settings page wording (79319494c4: "host" now
// says "daemon" or "computer" in the restart, update and update-when-idle text) and the skills card
// title, now "Tools & prompts" (75b4bb9fd8), changed. The three added bar strings are listed below.
// No other served string changed beyond the error codes above.
// Re-pinned 2026-12-31 for all ten locales after the information-only settings text was removed
// (owner request): the Preview viewer compatibility row, the Bots on Cloud note and the two
// notification explanations. Only those six strings were deleted; nothing was added or changed.
// Re-pinned 2026-12-31 after the Previews screen was removed, compared key by key with the release
// head, which reproduced every previous pin. Removed in all ten locales:
// workspace.header.actions.previews and the localApps keys only the removed app chooser used.
// productNavigation.workspaceTools.back now says "Back to tools" in every locale but uk.
// Both changes meet here. Also since the text-removal pins, compared the same way: the device access
// and hosted connector merges added 15 strings (deviceAccess, hostedConnector) and reworded the two
// preset hints, in all ten locales. Nothing of theirs was removed.
// Re-pinned 2027-01-01 for all ten locales, compared key by key with the previous pins' tree. Removed:
// the 70 settings.diagnostics.errorHistory strings (Recent issues was removed). Added:
// hostedConnector.tunnelTarget, the local app and local owner connection names and hints, and the
// German voice language. builtInTools.section now says "Tabs", since footer rows are listed apart.
// Re-pinned 2027-01-01 after the built-in connector tunnels, compared key by key with the previous
// pins' tree. Nothing was removed. Added: the tunnel strings of hostedConnector, whose internet line
// says what the sign-in page shows, the provider add-kind and custom command strings, and the private
// address confirmation. Reworded: four agUiSettings lines, the wrong password and pair device lines.
// Re-pinned 2027-01-01 for all ten locales: the devices "Ways to connect" heading now reads "Add a
// connection". The same re-pin picks up strings merged by #1128, #1140 and #1147 after the previous one.
// Re-pinned 2027-01-01 after the Community tab was folded away, compared key by key with the previous
// pins' tree. Removed: settings.explore.directory and the gallery community tab and empty strings.
// Added: the gallery community badge, and in uk the private address confirmation that was missing.
// Both re-pins above meet here. The only other difference from the release fixes' tree is the seven
// connector tunnel strings in hostedConnector.
// Re-pinned 2027-01-01 for all ten locales: the built-in Git history tab was removed, so its title,
// its off notice and the "Tabs" settings heading are gone. The branch graph strings added to the
// GitHub panel are excluded below. Only the built-in tools strings changed.
// Merged with the current release: the only difference from its tree is again the seven connector
// tunnel strings in hostedConnector.
// Re-pinned 2027-01-01 for all ten locales, compared key by key with the tree of the previous pins.
// Merged since then without a re-pin: the browserPressGuard strings (two hints reworded) and
// deviceList.connect.ways and waysOff. Connector tunnels: Cloudflare is greyed out, so
// hostedConnector.cloudflareNeeds gave way to cloudflareOff, and localOnly was added.
// Re-pinned after the pairing message fixes, compared key by key: only the two
// phoneAudit.invite.notInstalled strings changed, in every locale.
// Re-pinned after the account removal change (#1162), compared key by key: only
// settings.providers.instance.removeMessage changed, in every locale.
// Re-pinned when the Bot memory help said the approval depends on Amble permissions: only
// helpCenter.articles.memory.steps changed.
// Re-pinned after the payment press and submodule archive changes, compared key by key: the two
// browserPressGuard.master texts changed and two unpushedSubmoduleCommit strings were added.
const PRE_OVERLAY_HASH: Record<string, string> = {
  ar: "283f582a476324bcf15bd6907cea39b61a1589a72e41c4b893c323b7137978a1",
  en: "2a187b16cbbc0ddcfd4eaadf062abacb1e971237a910b22d9f3aa1f380623847",
  es: "7c62e76f97ffc39b974b3273932e4adfa1645f0f95e26eb04707a9fe1af33ed9",
  fr: "26808fa89f46da6367d8ac24060fd8418206f56ff79481a895b313cb47f8a62a",
  ja: "caa21877cfeb0757ca404df5c99f32b77f9a2288a46c7cdfd679a1b43c9b29c6",
  ko: "722430f82ac517d0cfa75c6e371bffcd290b722aec2db3f0b3b31ec80e5e6c7c",
  "pt-BR": "ad8bb35192aab7cb890c9fcd27b940f45e7e645c714a00c7fc2344ab9e0f26a7",
  ru: "2d8495b7aa7453de92fd0d27bb42a0c10702a829bf8bae70dcdd7266bdc8ee50",
  "zh-CN": "c47de1e288fd164a44a826f3c73a92bcab2001f010ea5583ac136ff8a8a8e579",
  uk: "431487bad87f66dc27215c7ebbd8176ce1368a0c22f65ecfa36118a28b6e25dd",
};

// Base keys added after Amble's previous baseline. The overlay takes them from the base.
const UPSTREAM_KEYS_NEWER_THAN_PRE_OVERLAY = [
  "workspace.git.actions.unavailable.pushUpstreamGone",
  "settings.host.appearance.icon.auto",
  "settings.host.appearance.icon.autoDetected",
  "settings.host.appearance.icon.options.desktop",
  "settings.host.appearance.icon.options.mini",
  "settings.host.appearance.icon.options.workstation",
  "settings.host.appearance.icon.options.cloud",
  "settings.host.appearance.icon.options.container",
  "settings.host.appearance.icon.options.board",
  "settings.host.appearance.icon.options.terminal",
  "settings.host.connectionKinds.local",
  "settings.host.connectionKinds.relay",
  "settings.host.connectionKinds.tailscale",
  "settings.host.connectionKinds.ssh",
  "settings.host.connectionKinds.direct",
  "settings.host.connectionKinds.routed",
];

// Amble namespaces added after the snapshot was taken. They are removed before hashing too.
const AMBLE_KEYS_NEWER_THAN_PRE_OVERLAY = [
  "settings.general.bangCommands",
  // The Shared page inventory was added after the snapshot, with English fallback.
  "sharedInventory",
  // The voice settings line that stands in for a variable with the old product name.
  "settings.voice.setByEnvironment",
  // The number of available plugin updates on Explore's Installed tab.
  "settings.explore.installedUpdates",
  // New Settings tab headings are covered by settings-tabs-resources.test.ts.
  "settingsTabs",
  // Given a translation when settings search started finding the spending limit.
  "builtInTools.replyCosts.limitTitle",
  // The GitHub panel's branch graph and commit checkout.
  "builtInTools.branchGraph",
  // Settings pages added after the snapshot: MCP Server, its tunnels, and Simulators.
  "mcpServer",
  "simulators",
  "tunnels",
  // Added with the redesigned chat apps page and the saved-item lists on Connections.
  "chatApps",
  "connectionLists",
  "remoteDesktopAgentVoice",
  // The button that reorders the sidebar's bottom icon row.
  "quickAccess.reorderIcons",
  // Added with the choice of what stays on the sidebar bar, present in all ten locales.
  "quickAccess.customizeBar",
  "quickAccess.customizeBarHint",
  "quickAccess.showOnBar",
  // Added with the late 0.2.9 changes: Bot correction rules and skill comparison, the context
  // handoff switch, the speech server fields and the commit-during-conflict reason.
  "botsCorrections",
  "contextHandoffSetting",
  "settings.voice.openai.speechServerHint",
  "settings.voice.openai.speechServerOfficial",
  "settings.voice.openai.speechServerRequired",
  "settings.voice.openai.voiceRemoved",
  "settings.voice.providers.openaiCompatible",
  "workspace.git.actions.unavailable.commitConflicts",
  // The Add a device row in Settings, Devices.
  "devices.addDevice",
  // Messages waiting on the computer: the queue kept by the host.
  "heldQueue",
  // A connected-app call that failed but may have run.
  "connectorOutcome",
  // A Send now whose answer was lost and could not be settled.
  "queueReceipt",
  // The retry row's closing wording names its attempts and the time waited.
  "failedReply.retry.reconnectedAfter",
  "failedReply.retry.gaveUp",
  "failedReply.retry.stoppedAfter",
  "voicePreview",
  "appBadge",
  "desktopBackground",
  "desktopKeyBar",
  "remoteAudioQuality",
  "desktopCodec",
  // Remote desktop: wake, resume offers, viewer status, warnings and consent.
  "remoteDesktopSession",
  "remoteDesktopViewer",
  "shareIn",
  "documentTools",
  "botsHeadings",
  "replySpeed",
  "secureKeys",
  "connectionUsage",
  "modelCatalogue",
  "reactions",
  "computerControl",
  "agentBrowserPreview",
  "agentDesktopPreview",
  "botsLiveVoice",
  "botsKnowledge",
  "credentialPool",
  "dangerousCommands",
  "sandboxTools",
  "toolApprovalRules",
  "agentProtections",
  "botsHandoffCard",
  "botsReviewDelegate",
  "botsActions",
  "scheduleRunOn",
  "setupWalkthrough",
  "welcomeInstall",
  "sharedContent",
  "deviceList",
  "botCheckpoints",
  "botCurator",
  "botImport",
  "connectors",
  "heartbeatTiming",
  "workspaceCleanup",
  "storePublish.consent",
  "storePublish.messages.consentFailed",
  "projectRemovalSchedules",
  "sharedChat",
  "waiting",
  "sendLater",
  "composer.clientCommands.sendLater",
  "productHelp.developerNoteTitle",
  "productHelp.developerNote",
  "productHelp.sendComments",
  "productHelp.feedbackFailed",
  // Added with the Files-tab office, Apple, spreadsheet and e-book readers.
  "panels.file.filePanels.builtin.office",
  "panels.file.filePanels.builtin.apple",
  "panels.file.filePanels.builtin.spreadsheet",
  "panels.file.filePanels.builtin.ebook",
  // Added with the Files-tab archive reader panel.
  "panels.file.filePanels.builtin.archive",
  // Added with the Files-tab audio player.
  "panels.file.filePanels.builtin.audio",
  // Added with the 0.2.5 integration: Amble Cloud usage, the recovered-database notice, browser agent
  // access, the recent-workspace switcher, remote sign-in help, the Play/App Store tool requirement
  // messages and a few single labels. Reviewed additions; no existing string was lost.
  "cloudUsage",
  "recoveredDatabase",
  "browserAgentAccess",
  "workspaceSwitcher",
  "panels.renderError",
  "sidebarCallout.olderRelayDevice",
  "serviceConnections.remoteSignIn",
  "serviceConnections.tokenSetup.advanced",
  "settings.plugins.gallery.actions.autoUpdate",
  "settings.shortcuts.help.switchRecentWorkspace",
  "settings.shortcuts.help.switchRecentWorkspaceReverse",
  "composer.attachments.attachPluginSource",
  "sidebar.workspace.actions.markAsRead",
  "sidebar.workspace.actions.markAsUnread",
  "storePublishTools.toolkit.messages.needMacSigning",
  "storePublishTools.toolkit.messages.needPlayKey",
  "storePublishTools.toolkit.messages.needAppStoreKey",
  "storePublishTools.toolkit.messages.needSigningRepo",
  "storePublishTools.toolkit.messages.needMatchPassword",
  "storePublishTools.toolkit.messages.needIdentity",
  "storePublishTools.toolkit.messages.needIdentityNextStep",
  "storePublishTools.toolkit.messages.needNewerClient",
  "storePublishTools.toolkit.messages.needAndroidBundle",
  "storePublishTools.toolkit.messages.needIosArtifact",
  "storePublishTools.toolkit.messages.needCapturesForFraming",
  "storePublishTools.toolkit.messages.needFramingOutput",
  "storePublishTools.toolkit.messages.needMacForCapture",
  "storePublishTools.toolkit.messages.needIosProject",
  "storePublishTools.toolkit.messages.needSnapfile",
  "storePublishTools.toolkit.messages.needAndroidProject",
  "storePublishTools.toolkit.messages.needScreengrabfile",
  "storePublishTools.toolkit.messages.needImageMagick",
  "storePublishTools.toolkit.messages.needXcode",
  "storePublishTools.toolkit.messages.needAndroidDevice",
  "storePublishTools.toolkit.messages.needAppleSession",
  "storePublishTools.toolkit.messages.needProjectForUiTest",
  "storePublishTools.toolkit.messages.needProjectForInstrumentation",
  "storePublishTools.toolkit.messages.consentSaved",
  "storePublishTools.toolkit.messages.consentStale",
  // Added with the prompt before a computer's plugin code runs in the app (new groups only).
  "settings.plugins.clientExecution",
  "settings.general.pluginExecutionBypass",
  // Added with live dictation, the pills position setting and the dependency alert reasons.
  "dependencyAlerts",
  "message.dictation.kept",
  "message.dictation.saveRecording",
  "message.dictation.microphoneBusy",
  "message.dictation.notSaved",
  "message.dictation.muteOtherSound",
  "message.dictation.liveStarted",
  "message.dictation.liveDone",
  "message.dictation.liveDone_one",
  "message.dictation.liveDone_few",
  "message.dictation.liveDone_many",
  "message.dictation.liveDone_other",
  "message.dictation.liveFailedKept",
  "settings.appearance.layout.pillsPosition",
  "settings.appearance.layout.pillsPositionHint",
  "settings.appearance.layout.pillsPositionBottom",
  "settings.appearance.layout.pillsPositionTop",
  "storePublish.prereq.moreDetail",
  "storePublish.prereq.lessDetail",
  "agentReplyDelivery",
  "orchestrationWorkerPermissions",
  "externalProtocolPrompt",
  "planCard",
  "settings.general.externalAppLinks",
  "storePublishTools.assistant",
  "workspace.linkActions.openFailed",
  "workspace.linkActions.openInExternalApp",
  "attachmentReader",
  "composer.errors.remoteAccountNeedsManagement",
  // Added with the active-device-first push timing setting, present in all ten locales.
  "settings.notifications.activeDeviceFirst",
  "subagents.parent.parentOnComputer",
  "subagents.waitingForYou",
  // Added with the Devices access, password and details screens, the password-protected pairing
  // line, and the reworded phone share messages. Devices > connected was reworded from "clients".
  "devices.access",
  "devices.password",
  "devices.auth",
  "devices.details",
  "devices.kind.host",
  "devices.connected",
  "pairing.device.passwordProtected",
  "phoneAudit.share.appsUnreachable",
  // Added with the slow-load note in the Share dialogs, present in all ten locales.
  "phoneAudit.share.slowLoading",
  "phoneAudit.share.projectUnavailable",
  "phoneAudit.share.projectsUnreachable",
  // The memory page no longer carries its long info line; its removal changes every pin, so the
  // hashes were re-pinned on 2026-12-15 with the groups above excluded.
  "agentMemory.info",
  // Added with the notification sound picker, present in all ten locales.
  "settings.notifications.tone",
  // Added with the new worktree folder setting, present in all ten locales.
  "worktreeDirectory",
  // Added with Settings > Worktrees (ADR-0448), present in all ten locales.
  "worktreeRetention",
  // Work on this computer: new strings in all ten locales.
  "workOnThisComputer",
  // Added with per-agent notification controls, present in all ten locales.
  "agentNotifications",
  // Added with the 0.2.7 Hermes audit features: prompt suggestions, restart recovery, turn work log,
  // queue retry waits, low-disk worktree guard, device permission choices, OpenRouter routing,
  // tool filters and the launch connection diff, present in all ten locales.
  "promptSuggestions",
  "restartRecovery",
  "turnWorkLog",
  "composer.queue.retryAt",
  "composer.queue.retryExhausted",
  "composer.queue.retryUnclear",
  "composer.queue.retryApproval",
  "newWorkspace.errors.lowDiskBlocked",
  "newWorkspace.errors.createAnyway",
  "settings.aiAgents.connections.openRouterRouting",
  "settings.aiAgents.tools.row.toolFilter",
  "settings.aiAgents.tools.row.toolFilterInclude",
  "settings.aiAgents.tools.row.toolFilterExclude",
  "settings.aiAgents.tools.field.toolFilterInclude",
  "settings.aiAgents.tools.field.toolFilterExclude",
  "settings.aiAgents.tools.field.toolFilterHint",
  "settings.aiAgents.tools.field.toolFilterExcludeHint",
  "settings.aiAgents.tools.field.toolFilterPlaceholder",
  "settings.aiAgents.tools.launchDiff",
  "settings.aiAgents.tools.validation.toolFilterInvalid",
  // 0.2.8: approval cards, check-ins, morning brief, move data, memory import, elevated input,
  // artifact comments and continuing a failed reply.
  "artifactsLibrary.comment",
  "artifactsLibrary.commentFailed",
  "artifactsLibrary.commentHint",
  "artifactsLibrary.commentNoBot",
  "artifactsLibrary.commentSendTo",
  "artifactsLibrary.commentSent",
  "artifactsLibrary.download",
  "artifactsLibrary.downloadFailed",
  "botsApprovalCard.command",
  "botsApprovalCard.why.credential_change",
  "botsApprovalCard.why.delete",
  "botsApprovalCard.why.other",
  "botsApprovalCard.why.pay",
  "botsApprovalCard.why.post",
  "botsApprovalCard.why.rules",
  "botsApprovalCard.why.send",
  "botsApprovalCard.why.share",
  "botsApprovalCard.why.widen",
  "botsCheckIns.itemNotUseful",
  "botsCheckIns.itemUseful",
  "botsCheckIns.learnedEdit",
  "botsCheckIns.learnedEmpty",
  "botsCheckIns.learnedSave",
  "botsCheckIns.learnedTitle",
  "botsCheckIns.recentFailed",
  "botsCheckIns.recentNothing",
  "botsCheckIns.recentRunning",
  "botsCheckIns.recentTitle",
  "botsCheckIns.turnOn",
  "botsCheckIns.unanswered",
  "botsEraseComputer.action",
  "botsEraseComputer.busy",
  "botsEraseComputer.cancel",
  "botsEraseComputer.confirm",
  "botsEraseComputer.confirmMessage",
  "botsEraseComputer.confirmTitle",
  "botsEraseComputer.done",
  "botsEraseComputer.empty",
  "botsEraseComputer.erasing",
  "botsEraseComputer.failed",
  "botsEraseComputer.hint",
  "botsEraseComputer.partly",
  "botsMorningBrief.covers",
  "botsMorningBrief.errFailed",
  "botsMorningBrief.errTime",
  "botsMorningBrief.hint",
  "botsMorningBrief.lookFour",
  "botsMorningBrief.lookHourly",
  "botsMorningBrief.lookOff",
  "botsMorningBrief.lookOnce",
  "botsMorningBrief.lookTwice",
  "botsMorningBrief.looks",
  "botsMorningBrief.moves",
  "botsMorningBrief.next",
  "botsMorningBrief.outside",
  "botsMorningBrief.outsideHint",
  "botsMorningBrief.time",
  "botsMorningBrief.title",
  "botsMoveData.action",
  "botsMoveData.cancel",
  "botsMoveData.confirm",
  "botsMoveData.confirmMessage",
  "botsMoveData.confirmTitle",
  "botsMoveData.done",
  "botsMoveData.hint",
  "botsMoveData.needsChat",
  "botsMoveData.nothing",
  "botsMoveData.onlyStaying",
  "botsMoveData.partly",
  "botsMoveData.unreadable",
  "botsPersonMemory.answer",
  "botsPersonMemory.clearSearch",
  "botsPersonMemory.copyPrompt",
  "botsPersonMemory.import",
  "botsPersonMemory.importAdd",
  "botsPersonMemory.importFound",
  "botsPersonMemory.importHint",
  "botsPersonMemory.importNone",
  "botsPersonMemory.importUse",
  "botsPersonMemory.noMatch",
  "botsPersonMemory.search",
  "elevatedInput.appliesNow",
  "elevatedInput.approveCode",
  "elevatedInput.approveTitle",
  "elevatedInput.enrollBody",
  "elevatedInput.enrollCancel",
  "elevatedInput.enrollCode",
  "elevatedInput.enrollConfirm",
  "elevatedInput.enrollTitle",
  "elevatedInput.enrollWaiting",
  "elevatedInput.failed",
  "elevatedInput.hint",
  "elevatedInput.levels.administrator-approval",
  "elevatedInput.levels.administrator-windows",
  "elevatedInput.levels.security-prompts",
  "elevatedInput.levels.standard",
  "elevatedInput.lockKeyboard",
  "elevatedInput.needsApproval",
  "elevatedInput.requestAccess",
  "elevatedInput.setupAdd",
  "elevatedInput.setupDeclined",
  "elevatedInput.setupHint",
  "elevatedInput.setupLabel",
  "elevatedInput.setupNeedsAllUsers",
  "elevatedInput.setupRemove",
  "elevatedInput.title",
  "failedReply.continueAction",
  "failedReply.continueMessage",
  "importSession.handoff.sources.grok",
  "artifactsLibrary.publishedKind.dashboard",
  "botCostHistory.thisWeekEstimate",
  "botCostHistory.tokensAllBots",
  "botCostHistory.tokensCache",
  "botCostHistory.tokensCost",
  "botCostHistory.tokensExport",
  "botCostHistory.tokensNone",
  "botCostHistory.tokensNote",
  "botCostHistory.tokensSection",
  "botCostHistory.tokensTotals",
  "botCostHistory.tokensUnavailable",
  "botsCheckIns.eventChatModel",
  "botsCheckIns.eventCheckedBy",
  "botsCheckIns.eventHeldCondition",
  "botsCheckIns.eventHeldLimit",
  "botsCheckIns.eventOnlyIf",
  "botsCheckIns.eventOnlyIfHint",
  "botsCheckIns.eventTest",
  "botsCheckIns.eventTestFailed",
  "botsCheckIns.eventTestFilters",
  "botsCheckIns.eventTestNone",
  "botsCheckIns.eventTestSkip",
  "botsCheckIns.eventTestWake",
  "botsCheckIns.eventUnchecked",
  "botsCheckIns.eventUseChatModel",
  "botsPersonMemory.everyHint",
  "botsPersonMemory.everyTitle",
  "botsSettings.approvals",
  "botsSettings.approvalsAllConnections",
  "botsSettings.approvalsAllowed",
  "botsSettings.approvalsAlways",
  "botsSettings.approvalsAskFirst",
  "botsSettings.approvalsConversation",
  "botsSettings.approvalsDefaults",
  "botsSettings.approvalsFailed",
  "botsSettings.approvalsIncomplete",
  "botsSettings.approvalsKindAllow",
  "botsSettings.approvalsKindAllowHint",
  "botsSettings.approvalsKindAsk",
  "botsSettings.approvalsKindAskHint",
  "botsSettings.approvalsKindDelete",
  "botsSettings.approvalsKindOther",
  "botsSettings.approvalsKindOtherHint",
  "botsSettings.approvalsKindPost",
  "botsSettings.approvalsKindSend",
  "botsSettings.approvalsKindSignIn",
  "botsSettings.approvalsKindSignInHint",
  "botsSettings.approvalsNone",
  "botsSettings.approvalsOpen",
  "botsSettings.approvalsRuns",
  "botsSettings.approvalsThisComputer",
  "botsSettings.approvalsTurnOff",
  "browserPush.allow",
  "browserPush.blocked",
  "browserPush.label",
  "browserPush.off",
  "browserPush.on",
  "browserPush.title",
  // Remote desktop gamepad passthrough (#694).
  "gamepad.toggle",
  // Added with the VPN row in Ways to connect.
  "phoneAudit.connect.ownVpn",
  "phoneAudit.connect.ownVpnHint",
  // The Team invite link page, present in all ten locales.
  "phoneAudit.invite.memberHeading",
  "phoneAudit.invite.memberBody",
  // Added with Search messages in Amble history, present in all ten locales.
  "transcriptSearch",
  // Added with the taken-over Bot browser and its take-over switch, present in all ten locales.
  "botsComputerPane.settings.takeoverTitle",
  "botsComputerPane.settings.takeoverHint",
  "botsComputerPane.settings.takeoverFailed",
  "botsComputerPane.detail.takeoverOff",
  // Added with the PolyForm Shield licence row in About, present in all ten locales.
  "phoneAudit.legal.amble",
  // Added with Check connection, the Amble tool group switches, New tab on phones and Wear OS.
  "connectionCheck.action",
  "connectionCheck.checking",
  "connectionCheck.hint",
  "connectionCheck.problem.incorrectPassword",
  "connectionCheck.problem.noAnswer",
  "connectionCheck.problem.otherComputer",
  "connectionCheck.problem.pairingRequired",
  "connectionCheck.problem.passwordRequired",
  "connectionCheck.problem.refused",
  "connectionCheck.problem.unreachable",
  "connectionCheck.stage.live",
  "connectionCheck.stage.reach",
  "connectionCheck.stage.signIn",
  "connectionCheck.status.passed",
  "connectionCheck.status.skipped",
  "connectionCheck.title",
  "productNavigation.workspaceTools.newTabHint",
  "settings.host.tools.groups.amble.hint",
  "settings.host.tools.groups.amble.title",
  "settings.host.tools.groups.bots.hint",
  "settings.host.tools.groups.bots.title",
  "settings.host.tools.groups.crossHost.hint",
  "settings.host.tools.groups.crossHost.title",
  "settings.host.tools.groups.publishing.hint",
  "settings.host.tools.groups.publishing.title",
  "settings.host.tools.groups.remoteDesktop.hint",
  "settings.host.tools.groups.remoteDesktop.title",
  "watchCompanion.wearTitle",
  // Asked before an opened pairing link replaces saved access, present in all ten locales.
  "pairing.hostConfirmation.replaceLogin.title",
  "pairing.hostConfirmation.replaceLogin.description",
  "pairing.hostConfirmation.replaceLogin.replace",
  // The Windows wording of the locked-screen remote desktop hint.
  "settings.hostSections.lockedHost.desktopHintWindows",
];

interface Node {
  [key: string]: unknown;
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === "object") {
    const node = value as Node;
    return Object.fromEntries(
      Object.keys(node)
        .sort()
        .map((key) => [key, sortKeys(node[key])]),
    );
  }
  return value;
}

function lookup(root: Node, path: string): unknown {
  return path.split(".").reduce<unknown>((node, key) => (node as Node | undefined)?.[key], root);
}

function without(root: Node, paths: string[]): Node {
  const copy = structuredClone(root);
  for (const path of paths) {
    const keys = path.split(".");
    // Drop the leaf, then any parent the removal leaves empty (a whole new group of keys).
    for (let depth = keys.length; depth > 0; depth--) {
      const parent = (
        depth === 1 ? copy : lookup(copy, keys.slice(0, depth - 1).join("."))
      ) as Node;
      delete parent[keys[depth - 1]];
      if (Object.keys(parent).length > 0) break;
    }
  }
  return copy;
}

describe("Amble i18n overlay", () => {
  it.each(Object.keys(PRE_OVERLAY_HASH))(
    "serves %s strings identical to the pre-overlay catalog",
    async (locale) => {
      await i18n.loadLanguages(locale);
      const bundle = i18n.getResourceBundle(locale, "translation") as Node;
      const isAmbleLocale = locale !== "uk";
      const comparable = without(bundle, [
        ...AMBLE_KEYS_NEWER_THAN_PRE_OVERLAY,
        ...(isAmbleLocale ? UPSTREAM_KEYS_NEWER_THAN_PRE_OVERLAY : []),
      ]);
      // Sentence keys carry their own full stops, so they are dropped by name, not by path.
      for (const sentence of Object.keys(botSettingsSentenceResources.en)) {
        delete comparable[sentence];
      }
      expect(typeof lookup(bundle, "shareIn.title")).toBe("string");
      const hash = createHash("sha256")
        .update(JSON.stringify(sortKeys(comparable)))
        .digest("hex");
      expect(hash).toBe(PRE_OVERLAY_HASH[locale]);
      if (isAmbleLocale) {
        for (const path of UPSTREAM_KEYS_NEWER_THAN_PRE_OVERLAY) {
          expect(typeof lookup(bundle, path)).toBe("string");
        }
      }
    },
  );

  it.each([
    ["ar", "مساحة عمل جديدة"],
    ["en", "New workspace"],
    ["es", "Nuevo espacio de trabajo"],
    ["fr", "Nouvel espace de travail"],
    ["ja", "新しいワークスペース"],
    ["ko", "새 워크스페이스"],
    ["pt-BR", "Novo workspace"],
    ["ru", "Новое рабочее пространство"],
    ["uk", "Новий робочий простір"],
    ["zh-CN", "新建工作区"],
  ])("heads the %s New workspace screen with its full name", async (locale, heading) => {
    await i18n.loadLanguages(locale);
    expect(i18n.getResource(locale, "translation", "newWorkspace.title")).toBe(heading);
  });

  it("serves Shared inventory copy in English and falls back for other locales", async () => {
    await i18n.loadLanguages(["en", "es"]);
    expect(i18n.getResource("en", "translation", "sharedInventory")).toEqual(
      sharedInventoryEnglish,
    );

    const translate = i18n.getFixedT("es");
    expect(translate("sharedInventory.received")).toBe(sharedInventoryEnglish.received);
    expect(translate("sharedInventory.teamMembers", { count: 1 })).toBe("1 team member");
    expect(translate("sharedInventory.teamMembers", { count: 2 })).toBe("2 team members");
  });

  it("keeps base keys and lets Amble win on conflicts", () => {
    expect(lookup(es as Node, "common.actions.back")).toBe(
      lookup(ambleEs as Node, "common.actions.back"),
    );
    expect(lookup(es as Node, "composer.attachments.addFile")).toBe(
      lookup(esDelta as Node, "composer.attachments.addFile"),
    );
    expect(lookup(ambleEs as Node, "composer.attachments.addFile")).not.toBe(
      lookup(es as Node, "composer.attachments.addFile"),
    );
    expect(lookup(en as Node, "pluginCombobox.empty")).toBe(
      lookup(ambleEn as Node, "pluginCombobox.empty"),
    );
  });

  it("merges nested objects and replaces leaves", () => {
    expect(mergeResources({ a: { b: "1", c: "2" } }, { a: { c: "3", d: "4" } })).toEqual({
      a: { b: "1", c: "3", d: "4" },
    });
  });
});
